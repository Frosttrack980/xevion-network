/*
# Enforce minimum deposit of 5 TON

## Summary
Deposits below 5 TON will no longer be credited to the user's balance.
The minimum is enforced inside the `credit_verified_deposit` database function
(server-side), so it applies regardless of how the deposit is submitted
(frontend, edge function, or direct call).

## Changes
1. Modified function: `credit_verified_deposit`
   - Added a guard: if `p_amount < 5`, the function records the deposit
     as 'failed' (when no existing record) or marks the existing record
     'failed', and returns an error — without crediting balance,
     total_deposited, or referral bonuses.
   - Deposits of 5 TON or more continue to work exactly as before.
   - No upper limit is imposed.

## Security
- No RLS or policy changes.
- The function remains SECURITY DEFINER with search_path = public.
- The tg_id ownership check is preserved.
*/

CREATE OR REPLACE FUNCTION public.credit_verified_deposit(
  p_profile_id uuid,
  p_tx_hash text,
  p_token text,
  p_amount numeric,
  p_receiving_address text,
  p_tg_id bigint DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_profile RECORD;
  v_referrer RECORD;
  v_existing RECORD;
  v_referral RECORD;
  v_referral_bonus numeric;
  v_bonus_exists RECORD;
BEGIN
  -- Verify caller owns this profile (defense-in-depth)
  SELECT * INTO v_profile FROM profiles WHERE id = p_profile_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('error', 'Profile not found');
  END IF;

  IF p_tg_id IS NOT NULL AND v_profile.tg_id != p_tg_id THEN
    RETURN jsonb_build_object('error', 'Access denied');
  END IF;

  SELECT * INTO v_existing FROM deposit_verifications WHERE tx_hash = p_tx_hash;
  IF FOUND AND v_existing.credited THEN
    RETURN jsonb_build_object('error', 'ALREADY_CREDITED', 'message', 'This transaction has already been credited');
  END IF;

  -- Enforce minimum deposit of 5 TON (or token equivalent)
  IF p_amount < 5 THEN
    IF v_existing IS NOT NULL THEN
      UPDATE deposit_verifications
      SET status = 'failed', verified_at = now(), credited = false
      WHERE id = v_existing.id;
    ELSE
      INSERT INTO deposit_verifications (profile_id, tx_hash, token, amount, status, receiving_address, verified_at, credited)
      VALUES (p_profile_id, p_tx_hash, p_token, p_amount, 'failed', p_receiving_address, now(), false);
    END IF;

    RETURN jsonb_build_object(
      'error', 'DEPOSIT_BELOW_MINIMUM',
      'message', 'Minimum deposit is 5 TON. Deposits below 5 TON are not credited.',
      'minimum', 5
    );
  END IF;

  IF v_existing IS NOT NULL THEN
    UPDATE deposit_verifications
    SET status = 'confirmed', verified_at = now(), credited = true
    WHERE id = v_existing.id;
  ELSE
    INSERT INTO deposit_verifications (profile_id, tx_hash, token, amount, status, receiving_address, verified_at, credited)
    VALUES (p_profile_id, p_tx_hash, p_token, p_amount, 'confirmed', p_receiving_address, now(), true);
  END IF;

  -- Credit the depositor: balance + total_deposited only, NOT withdrawable_balance
  UPDATE profiles
  SET balance = balance + p_amount,
      total_deposited = total_deposited + p_amount,
      verified_deposit = true
  WHERE id = p_profile_id;

  INSERT INTO transactions (profile_id, type, amount, status, description, tx_hash, token)
  VALUES (p_profile_id, 'deposit', p_amount, 'completed', 'Verified deposit via ' || p_token, p_tx_hash, p_token);

  -- Pay 15% referral bonus on EVERY qualifying deposit
  SELECT * INTO v_referral FROM referrals WHERE referred_id = p_profile_id LIMIT 1;
  IF FOUND THEN
    SELECT * INTO v_bonus_exists FROM deposit_referral_bonuses WHERE deposit_tx_hash = p_tx_hash;
    IF NOT FOUND THEN
      SELECT * INTO v_referrer FROM profiles WHERE id = v_referral.referrer_id FOR UPDATE;
      IF FOUND THEN
        v_referral_bonus := p_amount * 0.15;

        UPDATE profiles
        SET balance = balance + v_referral_bonus,
            withdrawable_balance = withdrawable_balance + v_referral_bonus
        WHERE id = v_referrer.id;

        INSERT INTO transactions (profile_id, type, amount, status, description)
        VALUES (v_referrer.id, 'referral', v_referral_bonus, 'completed', '15% referral bonus from deposit');

        INSERT INTO deposit_referral_bonuses (deposit_tx_hash, referrer_id, referred_id, deposit_amount, bonus_amount)
        VALUES (p_tx_hash, v_referrer.id, p_profile_id, p_amount, v_referral_bonus);

        UPDATE referrals SET bonus_paid = true WHERE id = v_referral.id;
      END IF;
    END IF;
  END IF;

  RETURN jsonb_build_object('success', true, 'amount', p_amount, 'token', p_token);
END;
$$;
