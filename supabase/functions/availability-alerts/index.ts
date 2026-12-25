// Boundary availability alerts.
// Actions:
//   answer     – called by the app after a player saves or changes their own answer. Admins and
//                managers get an alert when a player first says "I'm in", and whenever a player
//                changes an answer they had already given (including clearing it).
//   reminders  – called once a day by the database schedule (pg_cron) with the x-cron-key header.
//                Two days before each match or session, players who have not answered get one reminder.
// Deployed with JWT checking off because the schedule has no user sign-in; each action checks access itself.
import { createClient } from "npm:@supabase/supabase-js@2";
import webpush from "npm:web-push@3.6.7";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

const APP_URL = "https://jasonschmidt1983-ai.github.io/boundary-platform/";
const MANAGERS = ["admin"];
const TZ = "Australia/Sydney"; // Canberra time

// deno-lint-ignore no-explicit-any
type Sub = { id: string; user_id: string; endpoint: string; p256dh: string; auth: string };

function fmtDate(d: string) {
  return new Date(d + "T12:00:00Z").toLocaleDateString("en-AU", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
}
function localDatePlus(days: number) {
  const today = new Date().toLocaleDateString("en-CA", { timeZone: TZ }); // YYYY-MM-DD
  const d = new Date(today + "T12:00:00Z");
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

async function send(admin: any, subs: Sub[], payload: string) {
  let sent = 0;
  const dead: string[] = [];
  await Promise.all(subs.map(async (s) => {
    try {
      await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, payload, { TTL: 86400, urgency: "normal" });
      sent++;
    } catch (e) {
      const code = (e as { statusCode?: number }).statusCode;
      if (code === 404 || code === 410) dead.push(s.id);
    }
  }));
  if (dead.length) await admin.from("push_subscriptions").delete().in("id", dead);
  return sent;
}

async function loadItem(admin: any, workspaceId: string, type: string, id: string) {
  if (type === "fixture") {
    const { data } = await admin.from("tournament_fixtures").select("id, match_label, fixture_date, status")
      .eq("id", id).eq("workspace_id", workspaceId).maybeSingle();
    return data ? { label: data.match_label as string, date: data.fixture_date as string | null, cancelled: data.status === "cancelled" } : null;
  }
  const { data } = await admin.from("events").select("id, title, event_date").eq("id", id).eq("workspace_id", workspaceId).maybeSingle();
  return data ? { label: data.title as string, date: data.event_date as string | null, cancelled: false } : null;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
      auth: { autoRefreshToken: false, persistSession: false },
    });
    const body = await req.json().catch(() => ({}));

    const { data: cfg } = await admin.from("push_config").select("vapid_public, vapid_private").eq("id", 1).maybeSingle();
    if (!cfg) return json({ success: true, sent: 0, note: "Alerts are not configured yet." });
    webpush.setVapidDetails(APP_URL, cfg.vapid_public, cfg.vapid_private);

    // Administrator switches: no alerts for a team with phone alerts or availability turned off.
    const { data: off, error: switchError } = await admin.from("feature_switches").select("workspace_id")
      .in("feature", ["push", "availability"]).eq("enabled", false);
    if (switchError) return json({ error: "Alerts could not be checked. Nothing was sent." }, 503);
    const switchedOff = new Set((off || []).map((s) => s.workspace_id));

    // ---- Daily reminders (schedule only) ----
    if (body.action === "reminders") {
      const { data: keyRow } = await admin.from("availability_cron_key").select("key").eq("id", 1).maybeSingle();
      const given = req.headers.get("x-cron-key") || "";
      if (!keyRow || !given || given !== keyRow.key) return json({ error: "Not allowed." }, 403);

      const target = localDatePlus(2);
      const [{ data: fixtures }, { data: events }] = await Promise.all([
        admin.from("tournament_fixtures").select("id, workspace_id, match_label, fixture_date, status").eq("fixture_date", target).neq("status", "cancelled"),
        admin.from("events").select("id, workspace_id, title, event_date").eq("event_date", target),
      ]);
      const items = [
        ...(fixtures || []).map((f) => ({ type: "fixture", id: f.id, ws: f.workspace_id, label: f.match_label, date: f.fixture_date })),
        ...(events || []).map((e) => ({ type: "event", id: e.id, ws: e.workspace_id, label: e.title, date: e.event_date })),
      ].filter((it) => !switchedOff.has(it.ws));
      let sent = 0, players = 0;
      for (const it of items) {
        const [{ data: squad }, { data: answered }, { data: already }, { data: members }] = await Promise.all([
          admin.from("squad_members").select("id, user_id").eq("workspace_id", it.ws).not("user_id", "is", null),
          admin.from("availability").select("squad_member_id").eq("item_type", it.type).eq("item_id", it.id),
          admin.from("availability_alerts_sent").select("squad_member_id").eq("kind", "reminder").eq("item_type", it.type).eq("item_id", it.id),
          admin.from("memberships").select("user_id").eq("workspace_id", it.ws),
        ]);
        const skip = new Set([...(answered || []), ...(already || [])].map((r) => r.squad_member_id));
        const current = new Set((members || []).map((m) => m.user_id));
        const todo = (squad || []).filter((p) => !skip.has(p.id) && current.has(p.user_id));
        if (!todo.length) continue;
        const { data: subs } = await admin.from("push_subscriptions").select("id, user_id, endpoint, p256dh, auth")
          .eq("workspace_id", it.ws).in("user_id", todo.map((p) => p.user_id));
        const payload = JSON.stringify({
          title: "Can you make it?",
          body: `${it.label} is on ${fmtDate(it.date)}. Open Boundary and tap I'm in, Not sure or Can't make it.`,
          url: APP_URL,
        });
        sent += await send(admin, (subs || []) as Sub[], payload);
        players += todo.length;
        await admin.from("availability_alerts_sent").upsert(
          todo.map((p) => ({ workspace_id: it.ws, kind: "reminder", item_type: it.type, item_id: it.id, squad_member_id: p.id })),
          { onConflict: "kind,item_type,item_id,squad_member_id", ignoreDuplicates: true },
        );
      }
      return json({ success: true, date: target, items: items.length, players, sent });
    }

    // ---- Player answer alerts to admins and managers (signed-in player) ----
    if (body.action !== "answer") return json({ error: "Unsupported action." }, 400);
    const authHeader = req.headers.get("Authorization");
    if (!authHeader?.startsWith("Bearer ")) return json({ error: "Sign-in required." }, 401);
    const { data: userData, error: userError } = await admin.auth.getUser(authHeader.slice(7));
    if (userError || !userData.user) return json({ error: "Your sign-in could not be verified." }, 401);

    const LABEL: Record<string, string> = { yes: "In", maybe: "Not sure", no: "Can't make it" };
    const workspaceId = String(body.workspace_id || "");
    const type = String(body.item_type || "");
    const itemId = String(body.item_id || "");
    const prev = body.previous && LABEL[body.previous] ? String(body.previous) : null;
    const next = body.status && LABEL[body.status] ? String(body.status) : null;
    if (!["fixture", "event"].includes(type) || !itemId) return json({ error: "Missing details." }, 400);
    if (prev === next) return json({ success: true, sent: 0 });
    if (!prev && next !== "yes") return json({ success: true, sent: 0 }); // first answers only alert when "in"

    const { data: membership } = await admin.from("memberships").select("role")
      .eq("workspace_id", workspaceId).eq("user_id", userData.user.id).maybeSingle();
    if (!membership) return json({ error: "You are not a member of this team." }, 403);
    if (switchedOff.has(workspaceId)) return json({ success: true, sent: 0 });
    const { data: me } = await admin.from("squad_members").select("id, display_name")
      .eq("workspace_id", workspaceId).eq("user_id", userData.user.id).maybeSingle();
    if (!me) return json({ success: true, sent: 0 });

    // The saved answer must match what the app says it is now.
    const { data: row } = await admin.from("availability").select("status")
      .eq("workspace_id", workspaceId).eq("item_type", type).eq("item_id", itemId).eq("squad_member_id", me.id).maybeSingle();
    if ((row?.status || null) !== next) return json({ success: true, sent: 0 });

    const item = await loadItem(admin, workspaceId, type, itemId);
    if (!item || item.cancelled) return json({ success: true, sent: 0 });

    const { data: managers } = await admin.from("memberships").select("user_id")
      .eq("workspace_id", workspaceId).in("role", MANAGERS).neq("user_id", userData.user.id);
    const ids = (managers || []).map((m) => m.user_id);
    if (!ids.length) return json({ success: true, sent: 0 });
    const { data: subs } = await admin.from("push_subscriptions").select("id, user_id, endpoint, p256dh, auth")
      .eq("workspace_id", workspaceId).in("user_id", ids);

    const { count } = await admin.from("availability").select("id", { count: "exact", head: true })
      .eq("workspace_id", workspaceId).eq("item_type", type).eq("item_id", itemId).eq("status", "yes");
    const name = String(me.display_name || "A player").trim().slice(0, 80);
    const when = item.date ? ` on ${fmtDate(item.date)}` : "";
    let title: string, text: string;
    if (!prev) {
      title = `${name} is in`;
      text = `${name} can make ${item.label}${when}. ${count ?? 0} in so far.`;
    } else if (!next) {
      title = `${name} withdrew their answer`;
      text = `${name} was "${LABEL[prev]}" for ${item.label}${when} and has cleared it. ${count ?? 0} in now.`;
    } else {
      title = `${name} changed their answer`;
      text = `${item.label}${when}: was "${LABEL[prev]}", now "${LABEL[next]}". ${count ?? 0} in now.`;
    }
    const payload = JSON.stringify({ title, body: text, url: APP_URL });
    const sent = await send(admin, (subs || []) as Sub[], payload);
    return json({ success: true, sent, devices: (subs || []).length });
  } catch (e) {
    console.error(e);
    return json({ error: "The alerts service encountered an unexpected error." }, 500);
  }
});
