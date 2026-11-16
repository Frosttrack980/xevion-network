-- Revoke EXECUTE from PUBLIC on process_withdrawal_admin
-- (revoking from anon/authenticated wasn't enough; PUBLIC grant still applies)
REVOKE EXECUTE ON FUNCTION public.process_withdrawal_admin(uuid, text, text, text) FROM PUBLIC;
