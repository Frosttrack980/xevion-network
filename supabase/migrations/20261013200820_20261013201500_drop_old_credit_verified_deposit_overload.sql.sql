-- Drop the old credit_verified_deposit overload (without p_tg_id).
-- The new version with p_tg_id DEFAULT NULL is the only one we want.
DROP FUNCTION IF EXISTS public.credit_verified_deposit(uuid, text, text, numeric, text);

-- Re-verify EXECUTE is revoked from the remaining overload
REVOKE EXECUTE ON FUNCTION public.credit_verified_deposit(uuid, text, text, numeric, text, bigint) FROM anon, authenticated;

-- Re-verify create_task_verification_token EXECUTE is revoked from anon
REVOKE EXECUTE ON FUNCTION public.create_task_verification_token(uuid, uuid, bigint) FROM anon, authenticated;
