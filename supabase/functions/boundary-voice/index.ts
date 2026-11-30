// Scotty read-aloud for Boundary.
// Signed-in members send text; the function returns a short-lived link to an MP3 of it read by
// "Scotty – Newsreader from Australia" (ElevenLabs). Each piece of text is generated once, stored
// in the private 'voice' bucket under a hash of the text, and reused for everyone after that.
// The ElevenLabs key lives only in the ELEVENLABS_API_KEY secret, never in the app.
import { createClient } from "npm:@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

const VOICE_ID = "PHu8g8qpgxBEhHYfNhFa"; // Scotty – Newsreader from Australia
const MODEL = "eleven_multilingual_v2";
const MAX_CHARS = 2000;

async function sha256(s: string) {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return Array.from(new Uint8Array(d)).map((b) => b.toString(16).padStart(2, "0")).join("");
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
    const { data: membership } = await admin.from("memberships").select("role")
      .eq("workspace_id", workspaceId).eq("user_id", userData.user.id).maybeSingle();
    if (!membership) return json({ error: "You are not a member of this team." }, 403);

    const text = String(body.text || "").replace(/\s+/g, " ").trim().slice(0, MAX_CHARS);
    if (!text) return json({ error: "Nothing to read." }, 400);

    const path = `${workspaceId}/${await sha256(VOICE_ID + "|" + MODEL + "|" + text)}.mp3`;
    const signed = async () => {
      const { data } = await admin.storage.from("voice").createSignedUrl(path, 3600);
      return data?.signedUrl || null;
    };

    // Already made? Share the existing recording.
    const existing = await signed(); // returns null when the file does not exist yet
    if (existing) return json({ url: existing, cached: true });

    const key = Deno.env.get("ELEVENLABS_API_KEY");
    if (!key) return json({ error: "Scotty is not set up yet.", fallback: true }, 503);
    const tts = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${VOICE_ID}?output_format=mp3_44100_64`, {
      method: "POST",
      headers: { "xi-api-key": key, "Content-Type": "application/json", Accept: "audio/mpeg" },
      body: JSON.stringify({ text, model_id: MODEL, voice_settings: { stability: 0.5, similarity_boost: 0.75 } }),
    });
    if (!tts.ok) {
      const detail = await tts.text().catch(() => "");
      console.error("ElevenLabs error", tts.status, detail.slice(0, 300));
      return json({ error: tts.status === 401 ? "The ElevenLabs key was not accepted." : tts.status === 429 || /quota|credit/i.test(detail) ? "Scotty is out of credits." : "Scotty could not read this right now.", fallback: true }, 502);
    }
    const audio = new Uint8Array(await tts.arrayBuffer());
    const { error: upErr } = await admin.storage.from("voice").upload(path, audio, { contentType: "audio/mpeg", upsert: true });
    if (upErr) console.error("Upload failed", upErr.message);
    const url = await signed();
    if (!url) return json({ error: "The recording could not be saved.", fallback: true }, 500);
    return json({ url, cached: false });
  } catch (e) {
    console.error(e);
    return json({ error: "Read aloud had a problem.", fallback: true }, 500);
  }
});
