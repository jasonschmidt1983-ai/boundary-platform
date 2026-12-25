// Boundary push alerts.
// Actions:
//   public-key  – any signed-in member: returns the public key a device needs to subscribe.
//   notify      – managers (and coaches/captains for team publishing): posts an in-app
//                 announcement and sends a phone alert to every subscribed member.
// Signing keys are generated on first use and stored in push_config, which only this
// function (service role) can read. No personal details are ever put in an alert.
import { createClient } from "npm:@supabase/supabase-js@2";
import webpush from "npm:web-push@3.6.7";
import {roomRecipients} from "./roomRecipients.mjs";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

const APP_URL = "https://jasonschmidt1983-ai.github.io/boundary-platform/";
const MANAGERS = ["admin"];
const SELECTORS = ["admin", "coach", "captain"];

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

    // Must be enabled together with the staging RLS and frontend MFA flag.
    if (membership.role === "admin" && Deno.env.get("BOUNDARY_REQUIRE_ADMIN_MFA") === "true") {
      const { data: assurance, error: assuranceError } = await admin.auth.mfa.getAuthenticatorAssuranceLevel(authHeader.slice(7));
      if (assuranceError || assurance?.currentLevel !== "aal2" || assurance?.nextLevel !== "aal2") return json({ error: "Administrator verification required." }, 403);
    }

    // Load or create the signing keys.
    let { data: cfg } = await admin.from("push_config").select("vapid_public, vapid_private").eq("id", 1).maybeSingle();
    if (!cfg) {
      const keys = webpush.generateVAPIDKeys();
      await admin.from("push_config").insert({ id: 1, vapid_public: keys.publicKey, vapid_private: keys.privateKey });
      ({ data: cfg } = await admin.from("push_config").select("vapid_public, vapid_private").eq("id", 1).maybeSingle());
    }
    if (!cfg) return json({ error: "Alerts are not configured yet." }, 500);

    if (body.action === "public-key") return json({ publicKey: cfg.vapid_public });

    // Administrator switches. If they cannot be read, send nothing.
    const { data: switches, error: switchError } = await admin.from("feature_switches").select("feature, enabled").eq("workspace_id", workspaceId);
    const isOff = (feature: string) => !!switchError || (switches || []).some((s) => s.feature === feature && !s.enabled);

    // Idempotent first sign-in notification: one event per member/workspace.
    if (body.action === "first-sign-in") {
      const { data: firstEvent, error: firstError } = await admin
        .from("first_sign_in_notifications")
        .insert({ workspace_id: workspaceId, user_id: userData.user.id })
        .select("id")
        .maybeSingle();
      if (firstError) {
        if (firstError.code === "23505") return json({ success: true, already_notified: true, sent: 0 });
        console.error("First sign-in event could not be recorded:", firstError);
        return json({ error: "The first sign-in could not be recorded." }, 500);
      }
      if (!firstEvent) return json({ success: true, already_notified: true, sent: 0 });

      if (isOff("push")) return json({ success: true, sent: 0, switched_off: "push" });
      const { data: managers } = await admin.from("memberships").select("user_id")
        .eq("workspace_id", workspaceId).in("role", MANAGERS).neq("user_id", userData.user.id);
      const managerIds = (managers || []).map((m) => m.user_id);
      if (!managerIds.length) return json({ success: true, sent: 0 });

      const { data: managerSubs } = await admin.from("push_subscriptions")
        .select("id, user_id, endpoint, p256dh, auth")
        .eq("workspace_id", workspaceId).in("user_id", managerIds);
      const name = String(membership.display_name || "A new team member").trim().slice(0, 80);
      const roleLabel: Record<string, string> = {
        player: "Player", coach: "Coach", captain: "Captain",
        vice_captain: "Vice-captain", support: "Support", manager: "Manager", admin: "Administrator",
      };
      const payload = JSON.stringify({
        title: "Boundary",
        body: "Open Boundary to view your latest update.",
        url: APP_URL,
      });
      webpush.setVapidDetails(APP_URL, cfg.vapid_public, cfg.vapid_private); // sign the alert, or Apple/Google reject it
      let sent = 0;
      const dead: string[] = [];
      await Promise.all((managerSubs || []).map(async (s) => {
        try {
          await webpush.sendNotification(
            { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
            payload,
            { TTL: 86400, urgency: "normal" },
          );
          sent++;
        } catch (e) {
          const code = (e as { statusCode?: number }).statusCode;
          if (code === 404 || code === 410) dead.push(s.id);
        }
      }));
      if (dead.length) await admin.from("push_subscriptions").delete().in("id", dead);
      return json({ success: true, sent, devices: (managerSubs || []).length });
    }

    if (body.action !== "notify") return json({ error: "Unsupported action." }, 400);

    const kind = String(body.kind || "");
    if (switchError) return json({ error: "Alerts could not be checked. Nothing was sent." }, 503);
    if (["travel", "accommodation"].includes(kind) && isOff("travel")) return json({ success: true, sent: 0, switched_off: "travel" });
    if (kind === "announcement" && isOff("announcements")) return json({ success: true, sent: 0, switched_off: "announcements" });
    let title = "", message = "", url = APP_URL, record = true;
    let travelRecipients: Set<string> | null = null;
    if (kind === "fixture") {
      if (!MANAGERS.includes(membership.role)) return json({ error: "Only administrators can announce matches." }, 403);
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
      if (!MANAGERS.includes(membership.role)) return json({ error: "Only administrators can send announcements." }, 403);
      const { data: a } = await admin.from("announcements").select("title, body").eq("id", body.announcement_id).eq("workspace_id", workspaceId).maybeSingle();
      if (!a) return json({ error: "Announcement not found." }, 404);
      title = a.title; message = String(a.body || "").slice(0, 160); record = false;
    } else if (kind === "accommodation") {
      if (membership.role !== "admin") return json({error:"Only administrators can notify room occupants."},403);
      const {data:aal,error:ae}=await admin.auth.mfa.getAuthenticatorAssuranceLevel(authHeader.slice(7));
      if(ae||aal?.currentLevel!=="aal2"||aal?.nextLevel!=="aal2")return json({error:"Administrator verification required."},403);
      const anonKey=Deno.env.get("SUPABASE_ANON_KEY");if(!anonKey)return json({error:"Room access unavailable."},503);
      const caller=createClient(Deno.env.get("SUPABASE_URL")!,anonKey,{global:{headers:{Authorization:authHeader}},auth:{persistSession:false,autoRefreshToken:false}});
      const {data:plans,error:pe}=await caller.rpc("boundary_room_plans",{p_workspace:workspaceId});
      if(pe)return json({error:"Room access could not be verified."},403);
      travelRecipients=roomRecipients(plans,body.stay_id);
      if(travelRecipients===null)return json({error:"Published accommodation stay not available."},404);
      title="Boundary";message="Open Boundary to view your latest update.";record=false;
    } else if (kind === "travel") {
      if (membership.role !== "admin") return json({ error: "Only administrators can notify travellers." }, 403);
      const { data: aal, error: ae } = await admin.auth.mfa.getAuthenticatorAssuranceLevel(authHeader.slice(7));
      if (ae || aal?.currentLevel !== "aal2" || aal?.nextLevel !== "aal2") return json({ error: "Administrator verification required." }, 403);
      const {data:it,error:ie}=await admin.from("travel_itineraries").select("id,whole_team").eq("id",body.itinerary_id).eq("workspace_id",workspaceId).maybeSingle();
      if(ie||!it)return json({error:"Itinerary not available."},404);
      if(!it.whole_team){
        const {data:assigned,error:se}=await admin.from("travel_itinerary_members").select("user_id").eq("itinerary_id",it.id).eq("workspace_id",workspaceId);
        if(se)return json({error:"Sharing could not be checked."},500);
        travelRecipients=new Set((assigned||[]).map(x=>x.user_id));
      }
      title="Boundary";message="A private travel update is available. Open Boundary to view it.";record=false;
    } else return json({ error: "Unknown alert type." }, 400);

    if (record && !isOff("announcements")) {
      await admin.from("announcements").insert({
        workspace_id: workspaceId, title, body: message, author_name: membership.display_name || "Boundary",
      });
    }

    if (isOff("push")) return json({ success: true, sent: 0, switched_off: "push" });

    webpush.setVapidDetails(APP_URL, cfg.vapid_public, cfg.vapid_private);
    // Only people who still have access to this team receive alerts.
    const { data: memberRows } = await admin.from("memberships").select("user_id").eq("workspace_id", workspaceId);
    const current = new Set((memberRows || []).map((r) => r.user_id));
    const { data: allSubs } = await admin.from("push_subscriptions").select("id, user_id, endpoint, p256dh, auth").eq("workspace_id", workspaceId);
    const subs = (allSubs || []).filter((s) => current.has(s.user_id) && (travelRecipients===null || travelRecipients.has(s.user_id)));
    const payload = JSON.stringify({ title: "Boundary", body: "Open Boundary to view your latest update.", url: APP_URL });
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
