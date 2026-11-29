// Boundary push alerts.
// Actions:
//   public-key  – any signed-in member: returns the public key a device needs to subscribe.
//   notify      – managers (and coaches/captains for team publishing): posts an in-app
//                 announcement and sends a phone alert to every subscribed member.
// Signing keys are generated on first use and stored in push_config, which only this
// function (service role) can read. No personal details are ever put in an alert.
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
const MANAGERS = ["admin", "manager"];
const SELECTORS = ["admin", "manager", "coach", "captain", "vice_captain"];

function fmtDate(d: string | null) {
  if (!d) return "Date to be confirmed";
  return new Date(d + "T12:00:00Z").toLocaleDateString("en-AU", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
}
function fmtTime(t: string | null) {
  if (!t) return "time TBC";
  const [h, m] = t.split(":").map(Number);
  return `${h % 12 || 12}:${String(m).padStart(2, "0")} ${h < 12 ? "am" : "pm"}`;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader?.startsWith("Bearer ")) return json({ error: "Sign-in required." }, 401);
    const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
      auth: { autoRefreshToken: false, persistSession: false },
    });
    const { data: userData, error: userError } = await admin.auth.getUser(authHeader.slice(7));
    if (userError || !userData.user) return json({ error: "Your sign-in could not be verified." }, 401);

    const body = await req.json().catch(() => ({}));
    const workspaceId = String(body.workspace_id || "");
    const { data: membership } = await admin.from("memberships").select("role, display_name")
      .eq("workspace_id", workspaceId).eq("user_id", userData.user.id).maybeSingle();
    if (!membership) return json({ error: "You are not a member of this team." }, 403);

    // Load or create the signing keys.
    let { data: cfg } = await admin.from("push_config").select("vapid_public, vapid_private").eq("id", 1).maybeSingle();
    if (!cfg) {
      const keys = webpush.generateVAPIDKeys();
      await admin.from("push_config").insert({ id: 1, vapid_public: keys.publicKey, vapid_private: keys.privateKey });
      ({ data: cfg } = await admin.from("push_config").select("vapid_public, vapid_private").eq("id", 1).maybeSingle());
    }
    if (!cfg) return json({ error: "Alerts are not configured yet." }, 500);

    if (body.action === "public-key") return json({ publicKey: cfg.vapid_public });
    if (body.action !== "notify") return json({ error: "Unsupported action." }, 400);

    const kind = String(body.kind || "");
    let title = "", message = "", url = APP_URL, record = true;
    if (kind === "fixture") {
      if (!MANAGERS.includes(membership.role)) return json({ error: "Only managers can announce matches." }, 403);
      const { data: f } = await admin.from("tournament_fixtures").select("*").eq("id", body.fixture_id).eq("workspace_id", workspaceId).maybeSingle();
      if (!f) return json({ error: "Match not found." }, 404);
      title = `New match: ${f.match_label}`;
      message = `${fmtDate(f.fixture_date)}, ${fmtTime(f.start_time)}${f.venue ? ` at ${f.venue}` : ""}.`;
    } else if (kind === "team") {
      if (!SELECTORS.includes(membership.role)) return json({ error: "Only selectors can publish teams." }, 403);
      const { data: f } = await admin.from("tournament_fixtures").select("*").eq("id", body.fixture_id).eq("workspace_id", workspaceId).maybeSingle();
      if (!f) return json({ error: "Match not found." }, 404);
      title = `Team published: ${f.match_label}`;
      message = `The team for ${fmtDate(f.fixture_date)} is now in Boundary. Open the match to see the selection.`;
    } else if (kind === "announcement") {
      if (!MANAGERS.includes(membership.role)) return json({ error: "Only managers can send announcements." }, 403);
      const { data: a } = await admin.from("announcements").select("title, body").eq("id", body.announcement_id).eq("workspace_id", workspaceId).maybeSingle();
      if (!a) return json({ error: "Announcement not found." }, 404);
      title = a.title; message = String(a.body || "").slice(0, 160); record = false;
    } else return json({ error: "Unknown alert type." }, 400);

    if (record) {
      await admin.from("announcements").insert({
        workspace_id: workspaceId, title, body: message, author_name: membership.display_name || "Boundary",
      });
    }

    webpush.setVapidDetails(APP_URL, cfg.vapid_public, cfg.vapid_private);
    // Only people who still have access to this team receive alerts.
    const { data: memberRows } = await admin.from("memberships").select("user_id").eq("workspace_id", workspaceId);
    const current = new Set((memberRows || []).map((r) => r.user_id));
    const { data: allSubs } = await admin.from("push_subscriptions").select("id, user_id, endpoint, p256dh, auth").eq("workspace_id", workspaceId);
    const subs = (allSubs || []).filter((s) => current.has(s.user_id));
    const payload = JSON.stringify({ title, body: message, url });
    let sent = 0;
    const dead: string[] = [];
    await Promise.all((subs || []).map(async (s) => {
      try {
        await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, payload, { TTL: 86400 });
        sent++;
      } catch (e) {
        const code = (e as { statusCode?: number }).statusCode;
        if (code === 404 || code === 410) dead.push(s.id);
      }
    }));
    if (dead.length) await admin.from("push_subscriptions").delete().in("id", dead);
    return json({ success: true, sent, devices: (subs || []).length });
  } catch (e) {
    console.error(e);
    return json({ error: "The alerts service encountered an unexpected error." }, 500);
  }
});
