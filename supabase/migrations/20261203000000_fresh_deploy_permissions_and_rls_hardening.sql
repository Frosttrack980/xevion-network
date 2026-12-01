/*
# Fresh Deployment Permissions, RPC Trust Boundary, and Table RLS Hardening

## Purpose
Ensures a clean, least-privilege permission posture across fresh deployments and
in-place upgrades without changing any business logic, financial formulas, or
client/edge-function behavior.

## Verified Findings Remediated
1. `public.process_spin(uuid, bigint)`:
   - Re-granted to `anon, authenticated` in later spin migrations (`20261020130827`
     and `20261020170954`) even though clients invoke it through `supabase/functions/rpc`
     using `service_role`. Revoked from `PUBLIC, anon, authenticated`; granted to `service_role`.
2. Admin-only withdrawal RPCs (`process_withdrawal_admin`, `undo_paid_withdrawal`):
   - Previously granted `EXECUTE` to `authenticated`. Revoked from `PUBLIC, anon, authenticated`;
     granted exclusively to `service_role`.
3. `PUBLIC` EXECUTE inheritance & `verifiedRpc`-exclusive functions:
   - Revokes `ALL` (including inherited `PUBLIC` `EXECUTE`) from `PUBLIC, anon, authenticated`
     on all functions invoked solely via verified Edge Functions (`service_role`), including
     `claim_daily_reward`, `purchase_plan`, `set_notification_preference`, `complete_task`,
     `claim_bonus_spin_grant`, `expire_bonus_spins`, `get_claimable_bonus_grants`,
     `get_total_spin_count`, `fetch_spin_history`, `apply_referral`, `get_referral_stats`,
     `get_withdrawal_timing_notice`, `submit_support_message`, and all `get_my_*` read RPCs,
     plus both `swap_mnx_ton` overloads and trigger functions.
   - `public.get_withdrawal_minimum()` remains callable by `anon, authenticated` because
     `src/lib/api.ts` reads the public non-sensitive minimum withdrawal threshold directly.
4. `public.spin_prizes` column privilege regression:
   - Migration `20261026061443` granted table-wide `SELECT` to `anon, authenticated`,
     re-exposing the private `probability` column hidden by `20261011184153`.
   - Restores column-level `SELECT (id, prize_value, label, prize_order, color, is_active, created_at)`
     only for `anon, authenticated`, keeping `probability` strictly server-side.
5. `public.support_messages` open `anon` `INSERT` policy:
   - Support submission now routes exclusively through `verifiedRpc('submit_support_message', ...)`
     with Telegram HMAC verification. Drops the unauthenticated `anon_insert_support_messages`
     policy and revokes all table privileges from `PUBLIC, anon, authenticated`.
6. `public.deposit_address_audit_log`:
   - Explicitly revokes all privileges from `PUBLIC, anon, authenticated` as defense in depth.
*/

-- 1. Lock down spin_prizes so probability is never readable by anon/authenticated
REVOKE ALL PRIVILEGES ON TABLE public.spin_prizes FROM PUBLIC, anon, authenticated;
GRANT SELECT (id, prize_value, label, prize_order, color, is_active, created_at)
  ON TABLE public.spin_prizes TO anon, authenticated;
GRANT ALL PRIVILEGES ON TABLE public.spin_prizes TO service_role;

-- 2. Lock down support_messages direct inserts (all submissions go via verified rpc edge function)
DROP POLICY IF EXISTS "anon_insert_support_messages" ON public.support_messages;
REVOKE ALL PRIVILEGES ON TABLE public.support_messages FROM PUBLIC, anon, authenticated;
GRANT ALL PRIVILEGES ON TABLE public.support_messages TO service_role;

-- 3. Defense-in-depth on deposit_address_audit_log
REVOKE ALL PRIVILEGES ON TABLE public.deposit_address_audit_log FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT ON TABLE public.deposit_address_audit_log TO service_role;

-- 4. Lock down spin, daily reward, plan, task, wallet, referral, withdrawal, swap, and admin RPCs to service_role only
REVOKE ALL ON FUNCTION public.process_spin(uuid, bigint) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.process_spin(uuid, bigint) TO service_role;

REVOKE ALL ON FUNCTION public.claim_daily_reward(uuid, bigint) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_daily_reward(uuid, bigint) TO service_role;

REVOKE ALL ON FUNCTION public.purchase_plan(uuid, uuid, bigint) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.purchase_plan(uuid, uuid, bigint) TO service_role;

REVOKE ALL ON FUNCTION public.complete_task(uuid, uuid, bigint, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.complete_task(uuid, uuid, bigint, uuid) TO service_role;

REVOKE ALL ON FUNCTION public.create_task_verification_token(uuid, uuid, bigint) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_task_verification_token(uuid, uuid, bigint) TO service_role;

REVOKE ALL ON FUNCTION public.claim_mining(uuid, bigint) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_mining(uuid, bigint) TO service_role;

REVOKE ALL ON FUNCTION public.accrue_mining_earnings(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.accrue_mining_earnings(uuid) TO service_role;

REVOKE ALL ON FUNCTION public.connect_wallet(uuid, text, bigint) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.connect_wallet(uuid, text, bigint) TO service_role;

REVOKE ALL ON FUNCTION public.disconnect_wallet(uuid, bigint) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.disconnect_wallet(uuid, bigint) TO service_role;

REVOKE ALL ON FUNCTION public.apply_referral(uuid, text, bigint) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.apply_referral(uuid, text, bigint) TO service_role;

REVOKE ALL ON FUNCTION public.set_notification_preference(uuid, bigint, boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.set_notification_preference(uuid, bigint, boolean) TO service_role;

REVOKE ALL ON FUNCTION public.claim_bonus_spin_grant(uuid, bigint, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_bonus_spin_grant(uuid, bigint, uuid) TO service_role;

REVOKE ALL ON FUNCTION public.expire_bonus_spins(uuid, bigint) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.expire_bonus_spins(uuid, bigint) TO service_role;

REVOKE ALL ON FUNCTION public.get_claimable_bonus_grants(uuid, bigint) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_claimable_bonus_grants(uuid, bigint) TO service_role;

REVOKE ALL ON FUNCTION public.get_total_spin_count(uuid, bigint) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_total_spin_count(uuid, bigint) TO service_role;

REVOKE ALL ON FUNCTION public.fetch_spin_history(uuid, bigint, integer, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fetch_spin_history(uuid, bigint, integer, integer) TO service_role;

REVOKE ALL ON FUNCTION public.get_withdrawal_timing_notice(bigint) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_withdrawal_timing_notice(bigint) TO service_role;

REVOKE ALL ON FUNCTION public.swap_mnx_ton(uuid, bigint, text, numeric) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.swap_mnx_ton(uuid, bigint, text, numeric) TO service_role;

REVOKE ALL ON FUNCTION public.swap_mnx_ton(uuid, bigint, text, numeric, numeric) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.swap_mnx_ton(uuid, bigint, text, numeric, numeric) TO service_role;

REVOKE ALL ON FUNCTION public.request_withdrawal(uuid, numeric, text, bigint) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.request_withdrawal(uuid, numeric, text, bigint) TO service_role;

REVOKE ALL ON FUNCTION public.process_withdrawal_admin(uuid, text, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.process_withdrawal_admin(uuid, text, text, text) TO service_role;

REVOKE ALL ON FUNCTION public.process_withdrawal_paid_admin(uuid, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.process_withdrawal_paid_admin(uuid, text, text) TO service_role;

REVOKE ALL ON FUNCTION public.undo_paid_withdrawal(uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.undo_paid_withdrawal(uuid, text) TO service_role;

REVOKE ALL ON FUNCTION public.set_user_ban_status(uuid, boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.set_user_ban_status(uuid, boolean) TO service_role;

REVOKE ALL ON FUNCTION public.admin_list_users(text, text, text, integer, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_list_users(text, text, text, integer, integer) TO service_role;

REVOKE ALL ON FUNCTION public.admin_get_special_spin_access(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_get_special_spin_access(uuid) TO service_role;

REVOKE ALL ON FUNCTION public.admin_set_special_spin_access(uuid, boolean, boolean, boolean, boolean, boolean, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_set_special_spin_access(uuid, boolean, boolean, boolean, boolean, boolean, text) TO service_role;

REVOKE ALL ON FUNCTION public.admin_grant_bonus_spins(uuid[], integer, integer, integer, text, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_grant_bonus_spins(uuid[], integer, integer, integer, text, text, text) TO service_role;

REVOKE ALL ON FUNCTION public.admin_revoke_bonus_spins(uuid, integer, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_revoke_bonus_spins(uuid, integer, text) TO service_role;

REVOKE ALL ON FUNCTION public.admin_list_bonus_spin_grants(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_list_bonus_spin_grants(uuid) TO service_role;

-- 5. Lock down per-user read/support RPCs (all invoked exclusively via verified rpc edge function)
REVOKE ALL ON FUNCTION public.get_my_profile(uuid, bigint) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_my_profile(uuid, bigint) TO service_role;

REVOKE ALL ON FUNCTION public.get_my_transactions(uuid, bigint, text, integer, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_my_transactions(uuid, bigint, text, integer, integer) TO service_role;

REVOKE ALL ON FUNCTION public.get_my_deposit_verifications(uuid, bigint) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_my_deposit_verifications(uuid, bigint) TO service_role;

REVOKE ALL ON FUNCTION public.get_my_deposit_referral_bonuses(uuid, bigint) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_my_deposit_referral_bonuses(uuid, bigint) TO service_role;

REVOKE ALL ON FUNCTION public.get_my_referrals(uuid, bigint) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_my_referrals(uuid, bigint) TO service_role;

REVOKE ALL ON FUNCTION public.get_referral_stats(uuid, bigint) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_referral_stats(uuid, bigint) TO service_role;

REVOKE ALL ON FUNCTION public.get_my_support_messages(uuid, bigint) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_my_support_messages(uuid, bigint) TO service_role;

REVOKE ALL ON FUNCTION public.submit_support_message(uuid, bigint, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.submit_support_message(uuid, bigint, text, text) TO service_role;

REVOKE ALL ON FUNCTION public.get_my_swap_transactions(uuid, bigint) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_my_swap_transactions(uuid, bigint) TO service_role;

REVOKE ALL ON FUNCTION public.get_my_task_completions(uuid, bigint) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_my_task_completions(uuid, bigint) TO service_role;

REVOKE ALL ON FUNCTION public.get_my_user_plans(uuid, bigint) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_my_user_plans(uuid, bigint) TO service_role;

REVOKE ALL ON FUNCTION public.get_my_wallet_connection(uuid, bigint) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_my_wallet_connection(uuid, bigint) TO service_role;

REVOKE ALL ON FUNCTION public.get_my_withdrawal_requests(uuid, bigint) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_my_withdrawal_requests(uuid, bigint) TO service_role;

-- 6. Revoke direct PUBLIC/client EXECUTE on trigger helper functions
REVOKE ALL ON FUNCTION public.reject_banned_profile_mutation() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.snapshot_task_completion_reward() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.create_welcome_notification() FROM PUBLIC, anon, authenticated;

-- 7. Explicitly keep public.get_withdrawal_minimum() read-only for public catalog callers
REVOKE ALL ON FUNCTION public.get_withdrawal_minimum() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_withdrawal_minimum() TO anon, authenticated, service_role;
