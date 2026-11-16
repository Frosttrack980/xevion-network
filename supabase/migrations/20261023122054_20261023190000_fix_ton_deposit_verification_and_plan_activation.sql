/*
# Fix automatic TON deposit verification and mining-plan activation

## Summary
- Make the verified-deposit function use the selected mining plan and the real on-chain transaction hash.
- Remove the obsolete function overload that could route a request to the wrong crediting behavior.
- Keep custom TON deposits credited to the user's TON balance.
- Keep mining-plan payments out of the TON balance and record them as plan purchases.
- Make the on-chain transaction hash unique so one blockchain payment cannot be credited twice.

## Modified Tables
- `public.deposit_verifications`
  - Add a partial unique index on `on_chain_tx_hash` for confirmed or claimed payments.
  - Preserve the original wallet-submission identifier in `tx_hash`.

## Modified Functions
- Replace `public.credit_verified_deposit` with an atomic version that:
  1. Locks the user's profile before changing balances or plan state.
  2. Rejects a previously credited submission or on-chain transaction.
  3. Stores the real blockchain transaction hash.
  4. Credits custom TON deposits to `profiles.ton_balance`.
  5. Activates and records the selected plan without crediting its payment to `ton_balance`.
  6. Creates exactly one transaction-history record for the verified payment.

## Security
- Drop the obsolete six-argument overload so the verifier cannot select the legacy crediting path.
- Revoke direct execution from `PUBLIC`, `anon`, and `authenticated`.
- Grant execution only to `service_role`, used by the server-side verification function.

## Important Notes
1. No user records, balances, or history entries are deleted.
2. Existing pending submissions continue using their original `tx_hash` and can be retried.
3. The edge verifier must provide `p_plan_id` and `p_on_chain_tx_hash` when calling this function.
*/

DROP FUNCTION IF EXISTS public.credit_verified_deposit(uuid, text, text, numeric, text, bigint);
DROP FUNCTION IF EXISTS public.credit_verified_deposit(uuid, text, text, numeric, text, bigint, uuid);

CREATE UNIQUE INDEX IF NOT EXISTS deposit_verifications_on_chain_tx_hash_key
  ON public.deposit_verifications (on_chain_tx_hash)
  WHERE on_chain_tx_hash IS NOT NULL;

CREATE OR REPLACE FUNCTION public.credit_verified_deposit(
  p_profile_id uuid,
  p_tx_hash text,
  p_token text,
  p_amount numeric,
  p_receiving_address text,
  p_tg_id bigint DEFAULT NULL::bigint,
  p_plan_id uuid DEFAULT NULL::uuid,
  p_on_chain_tx_hash text DEFAULT NULL::text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_profile RECORD;
  v_plan RECORD;
  v_existing RECORD;
  v_referrer RECORD;
  v_referral RECORD;
  v_referral_bonus numeric;
  v_bonus_exists RECORD;
  v_expires_at timestamptz;
BEGIN
  SELECT * INTO v_profile
  FROM public.profiles
  WHERE id = p_profile_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('error', 'Profile not found');
  END IF;

  IF p_tg_id IS NOT NULL AND v_profile.tg_id != p_tg_id THEN
    RETURN jsonb_build_object('error', 'Access denied');
  END IF;

  IF p_token <> 'TON' OR p_amount IS NULL OR p_amount <= 0 THEN
    RETURN jsonb_build_object('error', 'Invalid deposit');
  END IF;

  IF p_plan_id IS NOT NULL THEN
    SELECT * INTO v_plan
    FROM public.investment_plans
    WHERE id = p_plan_id AND is_active = true;

    IF NOT FOUND THEN
      RETURN jsonb_build_object('error', 'Plan not found');
    END IF;

    IF p_amount < v_plan.price THEN
      RETURN jsonb_build_object(
        'error', 'PLAN_AMOUNT_TOO_LOW',
        'message', 'The deposit amount is below the selected plan price.'
      );
    END IF;
  END IF;

  SELECT * INTO v_existing
  FROM public.deposit_verifications
  WHERE profile_id = p_profile_id AND tx_hash = p_tx_hash
  FOR UPDATE;

  IF NOT FOUND AND p_on_chain_tx_hash IS NOT NULL THEN
    SELECT * INTO v_existing
    FROM public.deposit_verifications
    WHERE on_chain_tx_hash = p_on_chain_tx_hash
    FOR UPDATE;

    IF FOUND THEN
      IF v_existing.credited THEN
        RETURN jsonb_build_object('error', 'ALREADY_CREDITED', 'message', 'This transaction has already been credited');
      END IF;
      RETURN jsonb_build_object('error', 'ALREADY_PROCESSING', 'message', 'This transaction is already being processed');
    END IF;
  END IF;

  IF FOUND AND v_existing.credited THEN
    RETURN jsonb_build_object('error', 'ALREADY_CREDITED', 'message', 'This transaction has already been credited');
  END IF;

  IF p_amount < 5 THEN
    IF v_existing.id IS NOT NULL THEN
      UPDATE public.deposit_verifications
      SET status = 'failed', verified_at = now(), credited = false, failure_reason = 'Below minimum deposit'
      WHERE id = v_existing.id;
    ELSE
      INSERT INTO public.deposit_verifications (
        profile_id, tx_hash, token, amount, status, receiving_address, verified_at, credited, plan_id
      ) VALUES (
        p_profile_id, p_tx_hash, p_token, p_amount, 'failed', p_receiving_address, now(), false, p_plan_id
      );
    END IF;

    RETURN jsonb_build_object(
      'error', 'DEPOSIT_BELOW_MINIMUM',
      'message', 'Minimum deposit is 5 TON. Deposits below 5 TON are not credited.',
      'minimum', 5
    );
  END IF;

  IF v_existing.id IS NOT NULL THEN
    UPDATE public.deposit_verifications
    SET status = 'confirmed',
        verified_at = now(),
        credited = true,
        plan_id = p_plan_id,
        on_chain_tx_hash = p_on_chain_tx_hash,
        failure_reason = NULL
    WHERE id = v_existing.id;
  ELSE
    INSERT INTO public.deposit_verifications (
      profile_id, tx_hash, token, amount, status, receiving_address, verified_at, credited, plan_id, on_chain_tx_hash
    ) VALUES (
      p_profile_id, p_tx_hash, p_token, p_amount, 'confirmed', p_receiving_address, now(), true, p_plan_id, p_on_chain_tx_hash
    );
  END IF;

  UPDATE public.profiles
  SET total_deposited = total_deposited + p_amount,
      verified_deposit = true
  WHERE id = p_profile_id;

  IF p_plan_id IS NULL THEN
    UPDATE public.profiles
    SET ton_balance = ton_balance + p_amount
    WHERE id = p_profile_id;

    INSERT INTO public.transactions (profile_id, type, amount, status, description, tx_hash, token)
    VALUES (p_profile_id, 'deposit', p_amount, 'completed', 'Verified TON deposit', p_tx_hash, p_token);
  ELSE
    IF v_plan.duration_days > 0 THEN
      v_expires_at := now() + (v_plan.duration_days || ' days')::interval;
    ELSE
      v_expires_at := NULL;
    END IF;

    UPDATE public.profiles
    SET plan_id = p_plan_id
    WHERE id = p_profile_id;

    INSERT INTO public.user_plans (profile_id, plan_id, amount_paid, mining_rate, expires_at)
    VALUES (p_profile_id, p_plan_id, v_plan.price, v_plan.mining_rate, v_expires_at);

    INSERT INTO public.transactions (profile_id, type, amount, status, description, tx_hash, token)
    VALUES (p_profile_id, 'plan', p_amount, 'completed', 'Mining plan purchase: ' || v_plan.name, p_tx_hash, p_token);
  END IF;

  SELECT * INTO v_referral
  FROM public.referrals
  WHERE referred_id = p_profile_id
  LIMIT 1;

  IF FOUND THEN
    SELECT * INTO v_bonus_exists
    FROM public.deposit_referral_bonuses
    WHERE deposit_tx_hash = p_tx_hash;

    IF NOT FOUND THEN
      SELECT * INTO v_referrer
      FROM public.profiles
      WHERE id = v_referral.referrer_id
      FOR UPDATE;

      IF FOUND THEN
        v_referral_bonus := p_amount * 0.15;

        UPDATE public.profiles
        SET ton_balance = ton_balance + v_referral_bonus
        WHERE id = v_referrer.id;

        INSERT INTO public.transactions (profile_id, type, amount, status, description, token)
        VALUES (v_referrer.id, 'referral', v_referral_bonus, 'completed', '15% referral bonus from deposit', 'TON');

        INSERT INTO public.deposit_referral_bonuses (
          deposit_tx_hash, referrer_id, referred_id, deposit_amount, bonus_amount
        ) VALUES (
          p_tx_hash, v_referrer.id, p_profile_id, p_amount, v_referral_bonus
        );

        UPDATE public.referrals
        SET bonus_paid = true
        WHERE id = v_referral.id;
      END IF;
    END IF;
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'amount', p_amount,
    'token', p_token,
    'plan', CASE WHEN p_plan_id IS NULL THEN NULL ELSE v_plan.name END
  );
END;
$function$;

REVOKE EXECUTE ON FUNCTION public.credit_verified_deposit(uuid, text, text, numeric, text, bigint, uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.credit_verified_deposit(uuid, text, text, numeric, text, bigint, uuid, text) TO service_role;