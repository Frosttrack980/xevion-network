/*
# Pay referral bonus in TON instead of MNX

## Purpose
The 15% referral bonus was previously credited to the referrer's MNX `balance`
and `withdrawable_balance`. Since referrals are triggered by a TON deposit,
the bonus should be paid in TON. This migration changes the credit target from
`balance` / `withdrawable_balance` to `ton_balance`, and records the
transaction with `token = 'TON'` so the history and stats reflect TON correctly.

## Changes
1. `credit_verified_deposit` — referral bonus section:
   - Credits `ton_balance` (instead of `balance` + `withdrawable_balance`).
   - Inserts the referral transaction with `token = 'TON'`.
   - The bonus amount is still `p_amount * 0.15` (15% of the deposit amount in TON).
   - Duplicate-prevention via `deposit_referral_bonuses` table is unchanged.

2. `get_referral_stats` (both overloads) — unchanged:
   - Still sums `transactions.amount` where `type = 'referral'`.
   - The amounts are now TON values, so `total_earnings` correctly reports TON.

## Data safety
- No tables, columns, or existing rows are deleted or changed.
- Previously paid referral bonuses in MNX are not retroactively converted.
- Only future referral bonuses are affected.

## Security
- `credit_verified_deposit` remains SECURITY DEFINER with locked search_path.
- EXECUTE remains revoked from anon/authenticated (admin/service-role only).
- No RLS or policy changes.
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

  UPDATE profiles
  SET balance = balance + p_amount,
      total_deposited = total_deposited + p_amount,
      verified_deposit = true
  WHERE id = p_profile_id;

  INSERT INTO transactions (profile_id, type, amount, status, description, tx_hash, token)
  VALUES (p_profile_id, 'deposit', p_amount, 'completed', 'Verified deposit via ' || p_token, p_tx_hash, p_token);

  -- Pay 15% referral bonus in TON on EVERY qualifying deposit
  SELECT * INTO v_referral FROM referrals WHERE referred_id = p_profile_id LIMIT 1;
  IF FOUND THEN
    SELECT * INTO v_bonus_exists FROM deposit_referral_bonuses WHERE deposit_tx_hash = p_tx_hash;
    IF NOT FOUND THEN
      SELECT * INTO v_referrer FROM profiles WHERE id = v_referral.referrer_id FOR UPDATE;
      IF FOUND THEN
        v_referral_bonus := p_amount * 0.15;

        UPDATE profiles
        SET ton_balance = ton_balance + v_referral_bonus
        WHERE id = v_referrer.id;

        INSERT INTO transactions (profile_id, type, amount, status, description, token)
        VALUES (v_referrer.id, 'referral', v_referral_bonus, 'completed', '15% referral bonus from deposit', 'TON');

        INSERT INTO deposit_referral_bonuses (deposit_tx_hash, referrer_id, referred_id, deposit_amount, bonus_amount)
        VALUES (p_tx_hash, v_referrer.id, p_profile_id, p_amount, v_referral_bonus);

        UPDATE referrals SET bonus_paid = true WHERE id = v_referral.id;
      END IF;
    END IF;
  END IF;

  RETURN jsonb_build_object('success', true, 'amount', p_amount, 'token', p_token);
END;
$$;

REVOKE EXECUTE ON FUNCTION public.credit_verified_deposit(uuid, text, text, numeric, text, bigint) FROM anon, authenticated;
