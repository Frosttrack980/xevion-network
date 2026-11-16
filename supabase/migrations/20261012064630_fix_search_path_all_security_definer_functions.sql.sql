-- Fix all SECURITY DEFINER functions to have an explicit search_path = public
-- This prevents search path injection attacks

ALTER FUNCTION public.apply_referral(p_new_profile_id uuid, p_referral_code text) SET search_path = public;
ALTER FUNCTION public.claim_daily_reward(p_profile_id uuid) SET search_path = public;
ALTER FUNCTION public.claim_mining(p_profile_id uuid) SET search_path = public;
ALTER FUNCTION public.complete_task(p_profile_id uuid, p_task_id uuid) SET search_path = public;
ALTER FUNCTION public.connect_wallet(p_profile_id uuid, p_wallet_address text) SET search_path = public;
ALTER FUNCTION public.credit_verified_deposit(p_profile_id uuid, p_tx_hash text, p_token text, p_amount numeric, p_receiving_address text) SET search_path = public;
ALTER FUNCTION public.deduct_balance(uuid, numeric) SET search_path = public;
ALTER FUNCTION public.fetch_spin_history(p_profile_id uuid, p_tg_id bigint, p_limit int, p_offset int) SET search_path = public;
ALTER FUNCTION public.get_referral_stats(p_profile_id uuid) SET search_path = public;
ALTER FUNCTION public.process_spin(p_profile_id uuid) SET search_path = public;
ALTER FUNCTION public.process_withdrawal_admin(p_request_id uuid, p_action text, p_admin_note text, p_tx_hash text) SET search_path = public;
ALTER FUNCTION public.purchase_plan(p_profile_id uuid, p_plan_id uuid) SET search_path = public;
ALTER FUNCTION public.request_withdrawal(p_profile_id uuid, p_amount numeric, p_wallet text) SET search_path = public;
