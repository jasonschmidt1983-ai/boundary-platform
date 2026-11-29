// Score alerts for the Blind Cricket Live Scorecard.
// Anyone can follow a live game (no account). Only the scorer who registered the game
// (holding its secret token) can send alerts for it. Uses the same signing keys as Boundary.
import { createClient } from "npm:@supabase/supabase-js@2";
import webpush from "npm:web-push@3.6.7";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });
const SCORE_URL = "https://jasonschmidt1983-ai.github.io/blind-cricket-scorecard/";
const CODE_RE = /^[A-Z0-9]{5}$/;
const LEVELS = ["over", "key", "result"];
const MAX_FOLLOWERS = 400, MAX_ALERTS = 600;

async function sha256(s: string) {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return Array.from(new Uint8Array(d)).map((b) => b.toString(16).padStart(2, "0")).join("");
}
const clip = (v: unknown, n: number) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, n);

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "Use POST." }, 405);
  try {
    const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
      auth: { autoRefreshToken: false, persistSession: false },
    });
    const body = await req.json().catch(() => ({}));
    const action = String(body.action || "");
    const code = String(body.code || "").toUpperCase();

    let { data: cfg } = await admin.from("push_config").select("vapid_public, vapid_private").eq("id", 1).maybeSingle();
    if (!cfg) {
      const keys = webpush.generateVAPIDKeys();
      await admin.from("push_config").insert({ id: 1, vapid_public: keys.publicKey, vapid_private: keys.privateKey });
      ({ data: cfg } = await admin.from("push_config").select("vapid_public, vapid_private").eq("id", 1).maybeSingle());
    }
    if (!cfg) return json({ error: "Alerts are not available right now." }, 500);
    if (action === "public-key") return json({ publicKey: cfg.vapid_public });

    if (!CODE_RE.test(code)) return json({ error: "That game code is not valid." }, 400);

    // Scorer registers a new live game and receives its secret token (shown once).
    if (action === "register") {
      const { data: existing } = await admin.from("score_games").select("code").eq("code", code).maybeSingle();
      if (existing) return json({ error: "This game is already registered for alerts." }, 409);
      const token = Array.from(crypto.getRandomValues(new Uint8Array(24))).map((b) => b.toString(16).padStart(2, "0")).join("");
      const { error } = await admin.from("score_games").insert({ code, token_hash: await sha256(token), title: clip(body.title, 120) || null });
      if (error) return json({ error: "The game could not be registered for alerts." }, 500);
      return json({ token });
    }

    const { data: game } = await admin.from("score_games").select("code, token_hash, title, sent_count, last_sent_at").eq("code", code).maybeSingle();

    // A spectator follows (or changes their alert level for) a game.
    if (action === "follow") {
      if (!game) return json({ error: "Score alerts are not switched on for this game yet. Ask the scorer to open the latest version of the scorecard." }, 404);
      const sub = body.subscription || {};
      const endpoint = String(sub.endpoint || "");
      const level = LEVELS.includes(body.level) ? body.level : "over";
      if (!/^https:\/\//.test(endpoint) || !sub.keys?.p256dh || !sub.keys?.auth) return json({ error: "This phone could not be set up for alerts." }, 400);
      const { count } = await admin.from("score_followers").select("id", { count: "exact", head: true }).eq("code", code);
      if ((count || 0) >= MAX_FOLLOWERS) return json({ error: "This game has reached its alert limit." }, 429);
      const { error } = await admin.from("score_followers").upsert(
        { code, endpoint, p256dh: String(sub.keys.p256dh), auth: String(sub.keys.auth), level },
        { onConflict: "code,endpoint" },
      );
      if (error) return json({ error: "Alerts could not be turned on. Please try again." }, 500);
      return json({ success: true, level });
    }
    if (action === "unfollow") {
      await admin.from("score_followers").delete().eq("code", code).eq("endpoint", String(body.endpoint || ""));
      return json({ success: true });
    }

    // Everything below needs the scorer's token.
    if (!game || !body.token || (await sha256(String(body.token))) !== game.token_hash) return json({ error: "Only the scorer can send alerts for this game." }, 403);

    if (action === "end") {
      await admin.from("score_games").delete().eq("code", code); // followers removed with it
      return json({ success: true });
    }
    if (action !== "notify") return json({ error: "Unsupported action." }, 400);

    const kind = ["over", "key", "result"].includes(body.kind) ? body.kind : "key";
    if (game.sent_count >= MAX_ALERTS) return json({ error: "Alert limit reached for this game." }, 429);
    if (game.last_sent_at && Date.now() - new Date(game.last_sent_at).getTime() < 2000) return json({ error: "Please wait a moment." }, 429);
    const levels = kind === "over" ? ["over"] : kind === "key" ? ["over", "key"] : ["over", "key", "result"];
    const { data: subs } = await admin.from("score_followers").select("id, endpoint, p256dh, auth").eq("code", code).in("level", levels);
    await admin.from("score_games").update({ sent_count: game.sent_count + 1, last_sent_at: new Date().toISOString() }).eq("code", code);

    webpush.setVapidDetails(SCORE_URL, cfg.vapid_public, cfg.vapid_private);
    const payload = JSON.stringify({
      title: clip(body.title, 90) || clip(game.title, 90) || "Live score",
      body: clip(body.body, 220),
      url: SCORE_URL + "?game=" + code,
      tag: kind === "result" ? "bc-" + code + "-result" : "bc-" + code + "-" + kind,
    });
    let sent = 0;
    const dead: string[] = [];
    await Promise.all((subs || []).map(async (s) => {
      try {
        await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, payload, { TTL: kind === "result" ? 86400 : 600, urgency: "high" });
        sent++;
      } catch (e) {
        const st = (e as { statusCode?: number }).statusCode;
        if (st === 404 || st === 410) dead.push(s.id);
      }
    }));
    if (dead.length) await admin.from("score_followers").delete().in("id", dead);
    return json({ success: true, sent, followers: (subs || []).length });
  } catch (e) {
    console.error(e);
    return json({ error: "The alerts service had a problem." }, 500);
  }
});
