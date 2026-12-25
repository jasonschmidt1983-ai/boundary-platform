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
      .select("role, display_name").eq("workspace_id", workspaceId).eq("user_id", userData.user.id).maybeSingle();
    if (!membership || membership.role !== "admin") {
      return json({ error: "Only an administrator can manage access." }, 403);
    }

    // Must be enabled together with the staging RLS and frontend MFA flag.
    if (membership.role === "admin" && Deno.env.get("BOUNDARY_REQUIRE_ADMIN_MFA") === "true") {
      const { data: assurance, error: assuranceError } = await admin.auth.mfa.getAuthenticatorAssuranceLevel(authHeader.slice(7));
      if (assuranceError || assurance?.currentLevel !== "aal2" || assurance?.nextLevel !== "aal2") return json({ error: "Administrator verification required." }, 403);
    }

    const ASSIGNABLE = ["player", "coach", "captain", "vice_captain", "support", "manager"];

    // Every change is written to the audit history first. If that fails, nothing is changed.
    // Codes, email addresses and phone numbers are never written to it.
    const audit = async (action: string, targetId: string | null, targetName: string | null, detail: string | null = null) => {
      const { data, error } = await admin.from("admin_audit_log").insert({
        workspace_id: workspaceId, actor_id: userData.user.id, actor_name: (membership.display_name?.trim() || "Administrator").slice(0, 120),
        action, target_id: targetId, target_name: (targetName?.trim() || "Team member").slice(0, 120), detail, outcome: "started",
      }).select("id").single();
      if (error || !data) return null;
      return async (outcome: "done" | "failed", invitedId?: string) => {
        const { error: outcomeError } = await admin.from("admin_audit_log")
          .update({ outcome, ...(invitedId ? { target_id: invitedId } : {}) }).eq("id", data.id);
        if (outcomeError) console.error("Audit outcome could not be saved:", outcomeError.code);
      };
    };
    const notAudited = () => json({ error: "Nothing was changed, because the admin history could not be saved. Please try again." }, 503);

    // List everyone with access to this workspace (administrators only).
    if (body.action === "members") {
      const { data: rows, error } = await admin.from("memberships")
        .select("user_id, display_name, role, created_at").eq("workspace_id", workspaceId).order("created_at");
      if (error) return json({ error: "Team members could not be loaded." }, 500);
      const { data: contacts } = await admin.from("member_contacts").select("auth_user_id, email").eq("workspace_id", workspaceId);
      const emailFor = new Map((contacts || []).map((c) => [c.auth_user_id, c.email]));
      const { data: firsts } = await admin.from("first_sign_in_notifications")
        .select("user_id, first_signed_in_at, estimated").eq("workspace_id", workspaceId);
      const firstFor = new Map((firsts || []).map((f) => [f.user_id, f]));
      const members = await Promise.all((rows || []).map(async (m) => {
        let email = emailFor.get(m.user_id) || "";
        let lastSignIn: string | null = null;
        let invitedAt: string | null = null;
        let inviteSent = false;
        const { data: u } = await admin.auth.admin.getUserById(m.user_id);
        if (u?.user) { email = email || u.user.email || ""; lastSignIn = u.user.last_sign_in_at || null; invitedAt = u.user.invited_at || u.user.created_at || null; inviteSent = !!u.user.invited_at; }
        return { ...m, email, last_sign_in_at: lastSignIn, invited_at: invitedAt, invite_sent: inviteSent, first_signed_in_at: firstFor.get(m.user_id)?.first_signed_in_at || null, first_sign_in_estimated: !!firstFor.get(m.user_id)?.estimated, is_self: m.user_id === userData.user.id };
      }));
      return json({ members });
    }

    // Administrator only: create a one-time sign-in code for a team member, to share in person or by message.
    // Nothing is emailed, so work email link scanners cannot use it up.
    if (body.action === "signin-code") {
      if (membership.role !== "admin") return json({ error: "Only an administrator can create sign-in codes." }, 403);
      const targetId = String(body.user_id || "");
      if (!targetId || targetId === userData.user.id) return json({ error: "Choose a team member." }, 400);
      const { data: target } = await admin.from("memberships").select("role, display_name")
        .eq("workspace_id", workspaceId).eq("user_id", targetId).maybeSingle();
      if (!target) return json({ error: "That person no longer has access." }, 404);
      if (target.role === "admin") return json({ error: "Sign-in codes cannot be created for administrators." }, 403);
      const { data: u } = await admin.auth.admin.getUserById(targetId);
      const targetEmail = u?.user?.email;
      if (!targetEmail) return json({ error: "That account has no email address." }, 400);
      const finish = await audit("signin_code_created", targetId, target.display_name);
      if (!finish) return notAudited();
      const { data: link, error: linkError } = await admin.auth.admin.generateLink({ type: "recovery", email: targetEmail });
      const code = (link as { properties?: { email_otp?: string } } | null)?.properties?.email_otp;
      await finish(linkError || !code ? "failed" : "done");
      if (linkError || !code) return json({ error: "A sign-in code could not be created. Please try again." }, 500);
      return json({ code, email: targetEmail, name: target.display_name || targetEmail });
    }

    // Change someone's role, or remove their access.
    if (body.action === "set-role" || body.action === "remove") {
      const targetId = String(body.user_id || "");
      if (!targetId) return json({ error: "Choose a team member." }, 400);
      if (targetId === userData.user.id) return json({ error: "You cannot change or remove your own access." }, 400);
      const { data: target } = await admin.from("memberships").select("role, display_name")
        .eq("workspace_id", workspaceId).eq("user_id", targetId).maybeSingle();
      if (!target) return json({ error: "That person no longer has access." }, 404);
      if (target.role === "admin" && membership.role !== "admin") {
        return json({ error: "Only an administrator can change another administrator." }, 403);
      }
      if (body.action === "set-role") {
        const newRole = String(body.role || "");
        if (!ASSIGNABLE.includes(newRole)) return json({ error: "That role cannot be assigned here." }, 400);
        const finish = await audit("role_changed", targetId, target.display_name, `${target.role} to ${newRole}`);
        if (!finish) return notAudited();
        const { error } = await admin.from("memberships").update({ role: newRole })
          .eq("workspace_id", workspaceId).eq("user_id", targetId);
        await finish(error ? "failed" : "done");
        if (error) return json({ error: "The role could not be changed." }, 500);
        await admin.from("member_contacts").update({ role: newRole }).eq("workspace_id", workspaceId).eq("auth_user_id", targetId);
        const LABELS: Record<string, string> = { player: "a player", coach: "head coach", captain: "captain", vice_captain: "vice-captain", support: "liaison / support", manager: "a team manager" };
        return json({ success: true, message: `${target.display_name || "Member"} is now ${LABELS[newRole]}.` });
      }
      const finish = await audit("member_removed", targetId, target.display_name, `was ${target.role}`);
      if (!finish) return notAudited();
      const { error } = await admin.from("memberships").delete().eq("workspace_id", workspaceId).eq("user_id", targetId);
      await finish(error ? "failed" : "done");
      if (error) return json({ error: "Access could not be removed." }, 500);
      await admin.from("push_subscriptions").delete().eq("workspace_id", workspaceId).eq("user_id", targetId);
      await admin.from("member_contacts").update({ invitation_status: "Removed" }).eq("workspace_id", workspaceId).eq("auth_user_id", targetId);
      return json({ success: true, message: `${target.display_name || "Member"} no longer has access to Boundary.` });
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

    const finishInvite = await audit("member_invited", null, displayName, `as ${role}`);
    if (!finishInvite) return notAudited();
    const redirectTo = "https://jasonschmidt1983-ai.github.io/boundary-platform/";
    const { data: invited, error: inviteError } = await admin.auth.admin.inviteUserByEmail(email, {
      data: { display_name: displayName, workspace_id: workspaceId },
      redirectTo,
    });
    if (inviteError || !invited.user) {
      await finishInvite("failed");
      const code = (inviteError as { code?: string } | null)?.code || "";
      const msg = inviteError?.message || "";
      let friendly = "The invitation could not be sent. Please try again.";
      if (code === "over_email_send_rate_limit" || /rate limit/i.test(msg)) {
        friendly = "Boundary has reached its email limit, so this invitation was not sent. Set up your own email sending in Supabase (Authentication → Emails → SMTP), then try again.";
      } else if (code === "email_exists" || /already been registered|already registered/i.test(msg)) {
        // Someone who was removed earlier still has an account: restore their access instead.
        const { data: prior } = await admin.from("member_contacts").select("auth_user_id")
          .eq("workspace_id", workspaceId).eq("email", email).maybeSingle();
        if (prior?.auth_user_id) {
          const finishRestore = await audit("member_restored", prior.auth_user_id, displayName, `as ${role}`);
          if (!finishRestore) return notAudited();
          const { error: restoreError } = await admin.from("memberships").upsert({
            user_id: prior.auth_user_id, workspace_id: workspaceId, role, display_name: displayName,
          });
          await finishRestore(restoreError ? "failed" : "done");
          if (!restoreError) {
            await admin.from("member_contacts").update({ role, display_name: displayName, invitation_status: "Active", mobile: mobile || null })
              .eq("workspace_id", workspaceId).eq("email", email);
            return json({ success: true, message: `${displayName} already had an account, so their access has been restored. They can sign in now.` });
          }
        }
        friendly = "This email already has a Boundary account. Ask them to sign in, or use Forgot password.";
      }
      return json({ error: friendly }, 400);
    }

    const { error: memberError } = await admin.from("memberships").upsert({
      user_id: invited.user.id, workspace_id: workspaceId, role, display_name: displayName,
    });
    await finishInvite(memberError ? "failed" : "done", invited.user.id);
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
