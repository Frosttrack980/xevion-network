-- Lock down dangerous SECURITY DEFINER functions: revoke EXECUTE from anon
-- These functions perform privileged mutations and must not be callable by unauthenticated users

-- process_withdrawal_admin: admin-only function, should not be callable by anon at all
REVOKE EXECUTE ON FUNCTION public.process_withdrawal_admin(uuid, text, text, text) FROM anon;

-- credit_verified_deposit: called only by the verify-deposit edge function with service role key
REVOKE EXECUTE ON FUNCTION public.credit_verified_deposit(uuid, text, text, numeric, text) FROM anon;

-- deduct_balance: internal admin function, not called from frontend
REVOKE EXECUTE ON FUNCTION public.deduct_balance(uuid, numeric) FROM anon;
