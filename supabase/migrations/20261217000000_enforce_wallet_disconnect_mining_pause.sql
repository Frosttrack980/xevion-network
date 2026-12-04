/*
# Enforce Mining Accrual Pause While Wallet Is Disconnected

## Purpose
Fixes the bug where users who disconnect and later reconnect their TON wallet
receive retroactive mining rewards for the period while disconnected.

## Changes
1. Existing disconnected users & column default
   - Sets `last_mine_at = NULL` on all existing profiles where `wallet_address`
     is NULL or blank, without altering any earned AVX balances or mining plans.
   - Changes `public.profiles.last_mine_at` default to `NULL` so newly created
     profiles do not accumulate mining time prior to wallet connection.

2. Trigger enforcement (`public.enforce_wallet_mining_anchor`)
   - Guarantees at the database level that:
     - Whenever `wallet_address` is NULL or blank, `wallet_address` is normalized
       to `NULL` and `last_mine_at` is forced to `NULL` (mining stopped).
     - Whenever a profile transitions from disconnected (`wallet_address IS NULL`)
       to connected (`wallet_address IS NOT NULL`), `last_mine_at` is forced to
       `now()` so missed disconnected duration can never be credited retroactively.
   - Never alters `balance`, `total_mined`, `withdrawable_balance`, `eligible_mnx`,
     or `plan_id`.

3. Mining & Wallet RPC updates
   - `accrue_mining_earnings(uuid)` & `claim_mining(uuid, bigint)`:
     Preserves existing plan-rate behavior (including disabled plans for existing
     holders) while normalizing disconnected profiles to `last_mine_at = NULL`
     and returning 0 / `WALLET_REQUIRED`.
   - `disconnect_wallet(uuid, bigint)`:
     Locks the profile row, accrues any pending rewards earned *before*
     disconnection, clears `wallet_address = NULL` and `last_mine_at = NULL`,
     removes the `wallet_connections` row, and returns updated state.
   - `connect_wallet(uuid, text, bigint)`:
     Locks the profile row, never calls `accrue_mining_earnings` for a
     disconnected profile (only accrues up to `now()` when switching directly
     between two connected wallets), anchors `last_mine_at = now()`, assigns
     an active Free Plan if `plan_id IS NULL`, and returns updated profile fields.

4. Security
   - All RPCs remain `SECURITY DEFINER` with `SET search_path TO 'public'` and
     `EXECUTE` granted exclusively to `service_role`.
   - Trigger helper function `enforce_wallet_mining_anchor()` is revoked from
     `PUBLIC, anon, authenticated`.
*/

-- 1. Normalize existing disconnected profiles without touching balances or plans
UPDATE public.profiles
SET wallet_address = NULL,
    last_mine_at = NULL
WHERE wallet_address IS NULL
   OR btrim(wallet_address) = '';

ALTER TABLE public.profiles
  ALTER COLUMN last_mine_at SET DEFAULT NULL;

-- 2. Database-level trigger: disconnected wallets never hold a mining anchor,
--    and reconnecting always starts accrual fresh from now().
CREATE OR REPLACE FUNCTION public.enforce_wallet_mining_anchor()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
BEGIN
  IF NEW.wallet_address IS NULL OR btrim(NEW.wallet_address) = '' THEN
    NEW.wallet_address := NULL;
    NEW.last_mine_at := NULL;
  ELSIF TG_OP = 'INSERT'
     OR OLD.wallet_address IS NULL
     OR btrim(OLD.wallet_address) = '' THEN
    NEW.last_mine_at := now();
  END IF;

  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION public.enforce_wallet_mining_anchor() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_enforce_wallet_mining_anchor ON public.profiles;
CREATE TRIGGER trg_enforce_wallet_mining_anchor
  BEFORE INSERT OR UPDATE OF wallet_address, last_mine_at
  ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_wallet_mining_anchor();

-- 3. Mining accrual: stops completely while disconnected and preserves existing plan rates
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
  SELECT * INTO v_profile FROM public.profiles WHERE id = p_profile_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN 0;
  END IF;

  IF v_profile.wallet_address IS NULL OR btrim(v_profile.wallet_address) = '' THEN
    IF v_profile.wallet_address IS NOT NULL OR v_profile.last_mine_at IS NOT NULL THEN
      UPDATE public.profiles
      SET wallet_address = NULL,
          last_mine_at = NULL
      WHERE id = p_profile_id;
    END IF;
    RETURN 0;
  END IF;

  IF v_profile.last_mine_at IS NULL THEN
    UPDATE public.profiles SET last_mine_at = v_now WHERE id = p_profile_id;
    RETURN 0;
  END IF;

  v_hours := LEAST(GREATEST(EXTRACT(EPOCH FROM (v_now - v_profile.last_mine_at)) / 3600.0, 0), 168);

  -- Preserve existing users' assigned plan rate even if Admin disables the plan for new purchases.
  IF v_profile.plan_id IS NOT NULL THEN
    SELECT * INTO v_plan FROM public.investment_plans WHERE id = v_profile.plan_id;
  END IF;
  IF NOT FOUND OR v_profile.plan_id IS NULL THEN
    SELECT * INTO v_plan FROM public.investment_plans WHERE sort_order = 0 LIMIT 1;
  END IF;

  v_earned := COALESCE(v_plan.mining_rate, 0) * v_hours;

  UPDATE public.profiles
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
GRANT EXECUTE ON FUNCTION public.accrue_mining_earnings(uuid) TO service_role;

-- 4. Claim mining: requires an active connected wallet and returns updated balances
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
  SELECT * INTO v_profile FROM public.profiles WHERE id = p_profile_id AND tg_id = p_tg_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('error', 'Profile not found');
  END IF;

  IF v_profile.wallet_address IS NULL OR btrim(v_profile.wallet_address) = '' THEN
    IF v_profile.wallet_address IS NOT NULL OR v_profile.last_mine_at IS NOT NULL THEN
      UPDATE public.profiles
      SET wallet_address = NULL,
          last_mine_at = NULL
      WHERE id = p_profile_id;
    END IF;
    RETURN jsonb_build_object('error', 'WALLET_REQUIRED', 'message', 'Connect your TON wallet to start mining');
  END IF;

  v_earned := public.accrue_mining_earnings(p_profile_id);

  SELECT * INTO v_profile FROM public.profiles WHERE id = p_profile_id;

  IF v_profile.plan_id IS NOT NULL THEN
    SELECT * INTO v_plan FROM public.investment_plans WHERE id = v_profile.plan_id;
  END IF;
  IF NOT FOUND OR v_profile.plan_id IS NULL THEN
    SELECT * INTO v_plan FROM public.investment_plans WHERE sort_order = 0 LIMIT 1;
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

REVOKE ALL ON FUNCTION public.claim_mining(uuid, bigint) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_mining(uuid, bigint) TO service_role;

-- 5. Connect wallet: never accrue across disconnected periods; restart mining from now()
CREATE OR REPLACE FUNCTION public.connect_wallet(p_profile_id uuid, p_wallet_address text, p_tg_id bigint)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_wallet_address text := lower(btrim(p_wallet_address));
  v_profile RECORD;
  v_existing_profile_id uuid;
  v_free_plan_id uuid;
  v_now timestamptz := now();
BEGIN
  IF p_wallet_address IS NULL OR btrim(p_wallet_address) = '' THEN
    RETURN jsonb_build_object('error', 'INVALID_WALLET', 'message', 'Wallet address is required');
  END IF;

  SELECT * INTO v_profile
  FROM public.profiles
  WHERE id = p_profile_id AND tg_id = p_tg_id
  FOR UPDATE;

  IF NOT FOUND THEN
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

  -- Only accrue if switching directly between two active connected wallets;
  -- never retroactively credit any disconnected gap.
  IF v_profile.wallet_address IS NOT NULL
     AND btrim(v_profile.wallet_address) <> ''
     AND lower(btrim(v_profile.wallet_address)) <> v_wallet_address THEN
    PERFORM public.accrue_mining_earnings(p_profile_id);
    SELECT * INTO v_profile FROM public.profiles WHERE id = p_profile_id;
  END IF;

  IF v_profile.plan_id IS NULL THEN
    SELECT id INTO v_free_plan_id
    FROM public.investment_plans
    WHERE sort_order = 0 AND is_active = true
    LIMIT 1;
  END IF;

  UPDATE public.profiles
  SET wallet_address = v_wallet_address,
      last_mine_at = CASE
        WHEN v_profile.wallet_address IS NOT NULL
         AND lower(btrim(v_profile.wallet_address)) = v_wallet_address
         AND v_profile.last_mine_at IS NOT NULL
        THEN v_profile.last_mine_at
        ELSE v_now
      END,
      plan_id = COALESCE(v_profile.plan_id, v_free_plan_id)
  WHERE id = p_profile_id
  RETURNING * INTO v_profile;

  INSERT INTO public.wallet_connections (profile_id, wallet_address, wallet_type)
  VALUES (p_profile_id, v_wallet_address, 'ton')
  ON CONFLICT (profile_id)
  DO UPDATE SET wallet_address = EXCLUDED.wallet_address,
                wallet_type = EXCLUDED.wallet_type,
                connected_at = now();

  RETURN jsonb_build_object(
    'success', true,
    'wallet_address', v_profile.wallet_address,
    'last_mine_at', v_profile.last_mine_at,
    'balance', v_profile.balance,
    'total_mined', v_profile.total_mined,
    'withdrawable_balance', v_profile.withdrawable_balance,
    'eligible_mnx', v_profile.eligible_mnx
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.connect_wallet(uuid, text, bigint) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.connect_wallet(uuid, text, bigint) TO service_role;

-- 6. Disconnect wallet: credit rewards earned prior to disconnect, then pause mining (last_mine_at = NULL)
CREATE OR REPLACE FUNCTION public.disconnect_wallet(p_profile_id uuid, p_tg_id bigint)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_profile RECORD;
BEGIN
  SELECT * INTO v_profile
  FROM public.profiles
  WHERE id = p_profile_id AND tg_id = p_tg_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('error', 'PROFILE_NOT_FOUND');
  END IF;

  IF v_profile.wallet_address IS NOT NULL AND btrim(v_profile.wallet_address) <> '' THEN
    PERFORM public.accrue_mining_earnings(p_profile_id);
  END IF;

  UPDATE public.profiles
  SET wallet_address = NULL,
      last_mine_at = NULL
  WHERE id = p_profile_id
  RETURNING * INTO v_profile;

  DELETE FROM public.wallet_connections
  WHERE profile_id = p_profile_id;

  RETURN jsonb_build_object(
    'success', true,
    'wallet_address', NULL,
    'last_mine_at', NULL,
    'balance', v_profile.balance,
    'total_mined', v_profile.total_mined,
    'withdrawable_balance', v_profile.withdrawable_balance,
    'eligible_mnx', v_profile.eligible_mnx
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.disconnect_wallet(uuid, bigint) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.disconnect_wallet(uuid, bigint) TO service_role;
