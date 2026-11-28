-- Applied to the dedicated Boundary Supabase project on 28 November 2026.
ALTER TABLE public.workspaces ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "workspace_member_read" ON public.workspaces;
CREATE POLICY "workspace_member_read"
ON public.workspaces FOR SELECT
USING (public.boundary_is_member(id));

REVOKE EXECUTE ON FUNCTION public.boundary_is_member(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.boundary_is_member(uuid) TO authenticated;
REVOKE EXECUTE ON FUNCTION public.boundary_role(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.boundary_role(uuid) TO authenticated;
REVOKE EXECUTE ON FUNCTION public.boundary_guard_squad_updates() FROM PUBLIC, anon, authenticated;
