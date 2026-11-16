/*
# Revoke direct public EXECUTE on verified RPC functions

## Summary
After routing all profile-mutating RPCs through the verified `rpc` edge function
(which uses the service role key and verifies the Telegram initData signature),
the anon and authenticated roles no longer need direct EXECUTE on those functions.
Revoking it closes the impersonation vector where any anon-key caller could pass
another user's tg_id and profile_id to mutate that user's state.

## Modified Functions
The following SECURITY DEFINER functions have EXECUTE revoked from anon and
authenticated. They remain executable by the service role (used by edge functions)
and postgres/superuser:
- claim_mining
- claim_daily_reward
- process_spin
- purchase_plan
- complete_task
- connect_wallet
- disconnect_wallet
- swap_mnx_ton
- set_notification_preference
- claim_bonus_spin_grant
- expire_bonus_spins
- get_claimable_bonus_grants
- get_total_spin_count
- fetch_spin_history
- apply_referral

## Security
- These functions all accept a p_tg_id parameter that the client supplied. With
  direct EXECUTE open to anon, an attacker with the public anon key could call
  them with any victim's profile_id and tg_id. The functions' internal tg_id
  check only verified that the supplied tg_id matched the profile row — not that
  the caller actually owned that Telegram identity.
- After this change, the only path to these functions is the `rpc` edge function,
  which verifies the Telegram initData HMAC and confirms the caller's verified
  tg_id matches the p_tg_id parameter before invoking the function with the
  service role key (which bypasses RLS and EXECUTE grants).

## Important Notes
1. The `request_withdrawal` and `credit_verified_deposit` functions were already
   locked down in earlier migrations; this change covers the remaining surface.
2. Read-only public functions (e.g. on investment_plans, swap_settings) are
   unaffected and continue to work through normal table policies.
3. No data is changed; only EXECUTE privileges are narrowed.
4. If any legitimate client path still calls these RPCs directly, it will now
   receive a permission-denied error. All known client callers were routed
   through the `rpc` edge function in the same deployment.
*/

REVOKE EXECUTE ON FUNCTION public.claim_mining(uuid, bigint) FROM anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.claim_daily_reward(uuid, bigint) FROM anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.process_spin(uuid, bigint) FROM anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.purchase_plan(uuid, uuid, bigint) FROM anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.complete_task(uuid, uuid, bigint, uuid) FROM anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.connect_wallet(uuid, text, bigint) FROM anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.disconnect_wallet(uuid, bigint) FROM anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.swap_mnx_ton(uuid, bigint, text, numeric, numeric) FROM anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.set_notification_preference(uuid, bigint, boolean) FROM anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.claim_bonus_spin_grant(uuid, bigint, uuid) FROM anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.expire_bonus_spins(uuid, bigint) FROM anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.get_claimable_bonus_grants(uuid, bigint) FROM anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.get_total_spin_count(uuid, bigint) FROM anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.fetch_spin_history(uuid, bigint, integer, integer) FROM anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.apply_referral(uuid, text, bigint) FROM anon, authenticated;