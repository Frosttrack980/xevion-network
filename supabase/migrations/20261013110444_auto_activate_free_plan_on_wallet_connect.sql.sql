/*
# Auto-activate Free Plan on Wallet Connect

## Purpose
When a user connects their TON wallet for the first time, the Free Plan is
automatically assigned as their active plan. This removes the need for users
to manually activate the free plan before mining starts — once the wallet is
connected, mining begins immediately at the free plan's rate.

## Changes
1. Modifies `connect_wallet()` function: after successfully setting the wallet
   address, if the profile has no `plan_id` (NULL), assigns the Free Plan
   (the investment plan with `sort_order = 0`).
2. Existing profiles that already have a plan are not affected.
3. If no free plan exists in `investment_plans`, the function silently skips
   plan assignment (no error) to avoid breaking wallet connection.

## Security
- No RLS or policy changes.
- Function remains SECURITY DEFINER with locked-down search_path.
- Only modifies the calling user's own profile (verified via tg_id).
*/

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
    SELECT 1
    FROM public.profiles
    WHERE id = p_profile_id AND tg_id = p_tg_id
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

  UPDATE public.profiles
  SET wallet_address = v_wallet_address
  WHERE id = p_profile_id;

  INSERT INTO public.wallet_connections (profile_id, wallet_address, wallet_type)
  VALUES (p_profile_id, v_wallet_address, 'ton')
  ON CONFLICT (profile_id)
  DO UPDATE SET wallet_address = EXCLUDED.wallet_address,
    wallet_type = EXCLUDED.wallet_type,
    connected_at = now();

  -- Auto-assign the Free Plan if the user has no plan yet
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
