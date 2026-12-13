-- Staging-only remediation for the trigger helper identified by the live advisor.
-- Trigger invocation remains; clients do not need direct EXECUTE.
revoke execute on function public.announcement_reads_fill() from public,anon,authenticated;
