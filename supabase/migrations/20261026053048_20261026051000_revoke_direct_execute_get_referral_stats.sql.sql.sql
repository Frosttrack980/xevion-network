/*
# Revoke direct execute on get_referral_stats

1. Purpose
   get_referral_stats internally verifies tg_id ownership, but it was still directly
   callable by anon/authenticated. Revoke direct EXECUTE so callers must go through
   the verified rpc edge function proxy (which checks the Telegram signature and
   that params.p_tg_id === telegramUser.id before invoking).

2. Changes
   - REVOKE EXECUTE on get_referral_stats(uuid, bigint) FROM PUBLIC, anon.
   - GRANT EXECUTE to authenticated (the rpc proxy runs with the service role key,
     which bypasses RLS and EXECUTE grants, but keeping authenticated is harmless
     and consistent with the other get_my_* functions).

3. Security
   - No data modified. No tables or policies changed.
*/

REVOKE EXECUTE ON FUNCTION public.get_referral_stats(uuid, bigint) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_referral_stats(uuid, bigint) TO authenticated;
