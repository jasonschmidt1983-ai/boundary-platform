import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader?.startsWith("Bearer ")) return json({ error: "Sign-in required." }, 401);

    const url = Deno.env.get("SUPABASE_URL")!;
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const admin = createClient(url, serviceKey, { auth: { autoRefreshToken: false, persistSession: false } });
    const token = authHeader.slice(7);
    const { data: userData, error: userError } = await admin.auth.getUser(token);
    if (userError || !userData.user) return json({ error: "Your sign-in could not be verified." }, 401);

    const body = await req.json();
    const workspaceId = body.workspace_id;
    const { data: membership } = await admin.from("memberships")
      .select("role").eq("workspace_id", workspaceId).eq("user_id", userData.user.id).maybeSingle();
    if (!membership || !["admin", "manager"].includes(membership.role)) {
      return json({ error: "Only a team manager or administrator can invite people." }, 403);
    }

    if (body.action !== "invite") return json({ error: "Unsupported action." }, 400);
    const displayName = String(body.display_name || "").trim();
    const email = String(body.email || "").trim().toLowerCase();
    const mobile = String(body.mobile || "").trim();
    const role = String(body.role || "player");
    if (!displayName || !email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return json({ error: "Enter a name and valid email address." }, 400);
    }
    if (!["player", "coach", "captain", "vice_captain", "support", "manager"].includes(role)) {
      return json({ error: "That role cannot be assigned through an invitation." }, 400);
    }

    const redirectTo = "https://jasonschmidt1983-ai.github.io/boundary-platform/";
    const { data: invited, error: inviteError } = await admin.auth.admin.inviteUserByEmail(email, {
      data: { display_name: displayName, workspace_id: workspaceId },
      redirectTo,
    });
    if (inviteError || !invited.user) {
      const code = (inviteError as { code?: string } | null)?.code || "";
      const msg = inviteError?.message || "";
      let friendly = "The invitation could not be sent. Please try again.";
      if (code === "over_email_send_rate_limit" || /rate limit/i.test(msg)) {
        friendly = "Boundary has reached its email limit, so this invitation was not sent. Set up your own email sending in Supabase (Authentication → Emails → SMTP), then try again.";
      } else if (code === "email_exists" || /already been registered|already registered/i.test(msg)) {
        friendly = "This email already has a Boundary account. Ask them to sign in, or use Forgot password.";
      }
      return json({ error: friendly }, 400);
    }

    const { error: memberError } = await admin.from("memberships").upsert({
      user_id: invited.user.id, workspace_id: workspaceId, role, display_name: displayName,
    });
    if (memberError) return json({ error: "Invitation sent, but workspace access could not be saved. Contact the administrator." }, 500);

    const { error: contactError } = await admin.from("member_contacts").upsert({
      workspace_id: workspaceId, email, mobile: mobile || null, display_name: displayName,
      role, invitation_status: "Invited", auth_user_id: invited.user.id,
    }, { onConflict: "workspace_id,email" });
    if (contactError) return json({ error: "Invitation sent, but the private contact record could not be saved." }, 500);

    return json({ success: true, message: "Invitation sent." });
  } catch (_error) {
    return json({ error: "The invitation service encountered an unexpected error." }, 500);
  }
});
