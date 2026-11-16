-- Revoke EXECUTE from PUBLIC on admin-only SECURITY DEFINER functions.
-- The previous migration revoked from anon/authenticated directly, but
-- those roles inherit from PUBLIC, so the grant persisted via PUBLIC.
-- This fixes the issue by revoking from PUBLIC and granting only to service_role.

REVOKE EXECUTE ON FUNCTION public.credit_verified_deposit(uuid, text, text, numeric, text, bigint) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.create_task_verification_token(uuid, uuid, bigint) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.process_withdrawal_admin(uuid, text, text, text) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION public.credit_verified_deposit(uuid, text, text, numeric, text, bigint) TO service_role;
GRANT EXECUTE ON FUNCTION public.create_task_verification_token(uuid, uuid, bigint) TO service_role;
GRANT EXECUTE ON FUNCTION public.process_withdrawal_admin(uuid, text, text, text) TO service_role;
