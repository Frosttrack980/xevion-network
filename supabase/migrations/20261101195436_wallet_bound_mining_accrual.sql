CREATE OR REPLACE FUNCTION public.accrue_mining_earnings(p_profile_id uuid)
RETURNS numeric
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_profile RECORD;
  v_plan RECORD;
  v_now timestamptz := now();
  v_hours numeric;
  v_earned numeric := 0;
BEGIN
  SELECT * INTO v_profile FROM profiles WHERE id = p_profile_id FOR UPDATE;
  IF NOT FOUND OR v_profile.wallet_address IS NULL THEN
    RETURN 0;
  END IF;

  IF v_profile.last_mine_at IS NULL THEN
    UPDATE profiles SET last_mine_at = v_now WHERE id = p_profile_id;
    RETURN 0;
  END IF;

  v_hours := LEAST(GREATEST(EXTRACT(EPOCH FROM (v_now - v_profile.last_mine_at)) / 3600.0, 0), 168);

  SELECT * INTO v_plan FROM investment_plans WHERE id = v_profile.plan_id AND is_active = true;
  IF NOT FOUND THEN
    SELECT * INTO v_plan FROM investment_plans WHERE sort_order = 0 LIMIT 1;
  END IF;

  v_earned := COALESCE(v_plan.mining_rate, 0) * v_hours;

  UPDATE profiles
  SET balance = balance + v_earned,
      total_mined = total_mined + v_earned,
      withdrawable_balance = withdrawable_balance + v_earned,
      eligible_mnx = eligible_mnx + v_earned,
      last_mine_at = v_now
  WHERE id = p_profile_id;

  RETURN v_earned;
END;
$function$;

REVOKE ALL ON FUNCTION public.accrue_mining_earnings(uuid) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.claim_mining(p_profile_id uuid, p_tg_id bigint)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_profile RECORD;
  v_plan RECORD;
  v_earned numeric;
BEGIN
  SELECT * INTO v_profile FROM profiles WHERE id = p_profile_id AND tg_id = p_tg_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('error', 'Profile not found');
  END IF;

  IF v_profile.wallet_address IS NULL THEN
    RETURN jsonb_build_object('error', 'WALLET_REQUIRED', 'message', 'Connect your TON wallet to start mining');
  END IF;

  v_earned := accrue_mining_earnings(p_profile_id);

  SELECT * INTO v_profile FROM profiles WHERE id = p_profile_id;

  SELECT * INTO v_plan FROM investment_plans WHERE id = v_profile.plan_id AND is_active = true;
  IF NOT FOUND THEN
    SELECT * INTO v_plan FROM investment_plans WHERE sort_order = 0 LIMIT 1;
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'earned', v_earned,
    'rate', COALESCE(v_plan.mining_rate, 0),
    'balance', v_profile.balance,
    'total_mined', v_profile.total_mined,
    'withdrawable_balance', v_profile.withdrawable_balance,
    'eligible_mnx', v_profile.eligible_mnx,
    'last_mine_at', v_profile.last_mine_at
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.connect_wallet(p_profile_id uuid, p_wallet_address text, p_tg_id bigint)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_wallet_address text := lower(btrim(p_wallet_address));
  v_existing_profile_id uuid;
  v_free_plan_id uuid;
BEGIN
  IF p_wallet_address IS NULL OR btrim(p_wallet_address) = '' THEN
    RETURN jsonb_build_object('error', 'INVALID_WALLET', 'message', 'Wallet address is required');
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.profiles WHERE id = p_profile_id AND tg_id = p_tg_id
  ) THEN
    RETURN jsonb_build_object('error', 'PROFILE_NOT_FOUND');
  END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended(v_wallet_address, 0));

  SELECT id INTO v_existing_profile_id
  FROM public.profiles
  WHERE lower(btrim(wallet_address)) = v_wallet_address
    AND id <> p_profile_id
  LIMIT 1;

  IF v_existing_profile_id IS NOT NULL THEN
    RETURN jsonb_build_object(
      'error', 'WALLET_ALREADY_CONNECTED',
      'message', 'This wallet is already connected to another account'
    );
  END IF;

  PERFORM public.accrue_mining_earnings(p_profile_id);

  UPDATE public.profiles
  SET wallet_address = v_wallet_address,
      last_mine_at = now()
  WHERE id = p_profile_id;

  INSERT INTO public.wallet_connections (profile_id, wallet_address, wallet_type)
  VALUES (p_profile_id, v_wallet_address, 'ton')
  ON CONFLICT (profile_id)
  DO UPDATE SET wallet_address = EXCLUDED.wallet_address,
                wallet_type = EXCLUDED.wallet_type,
                connected_at = now();

  SELECT id INTO v_free_plan_id
  FROM public.investment_plans
  WHERE sort_order = 0 AND is_active = true
  LIMIT 1;

  IF v_free_plan_id IS NOT NULL THEN
    UPDATE public.profiles
    SET plan_id = v_free_plan_id
    WHERE id = p_profile_id AND plan_id IS NULL;
  END IF;

  RETURN jsonb_build_object('success', true);
END;
$function$;

CREATE OR REPLACE FUNCTION public.disconnect_wallet(p_profile_id uuid, p_tg_id bigint)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.profiles WHERE id = p_profile_id AND tg_id = p_tg_id
  ) THEN
    RETURN jsonb_build_object('error', 'PROFILE_NOT_FOUND');
  END IF;

  PERFORM public.accrue_mining_earnings(p_profile_id);

  UPDATE public.profiles
  SET wallet_address = NULL,
      last_mine_at = now()
  WHERE id = p_profile_id;

  DELETE FROM public.wallet_connections
  WHERE profile_id = p_profile_id;

  RETURN jsonb_build_object('success', true);
END;
$function$;