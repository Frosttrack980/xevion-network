/*
# Separate TON deposits from mining-plan activation

1. Purpose
- Credit custom deposits to `profiles.ton_balance`.
- Activate a selected mining plan directly after its TON payment is verified.
- Prevent plan payments from being added to the spendable TON balance.

2. Modified Tables
- Add nullable `deposit_verifications.plan_id` to remember whether a verified payment is for a mining plan.
- Existing rows remain unchanged and continue to represent custom deposits.

3. Modified Function
- Replace `credit_verified_deposit` while preserving its secure profile and Telegram ownership checks.
- Custom deposits update TON balance.
- Plan deposits validate the active plan price, activate the plan, and create the user plan record.

4. Data Safety
- No rows or columns are deleted.
- Existing balances and verified deposit totals are preserved.
- Duplicate transaction protection remains in place.
*/

ALTER TABLE public.deposit_verifications
ADD COLUMN IF NOT EXISTS plan_id uuid REFERENCES public.investment_plans(id);

CREATE OR REPLACE FUNCTION public.credit_verified_deposit(
  p_profile_id uuid,
  p_tx_hash text,
  p_token text,
  p_amount numeric,
  p_receiving_address text,
  p_tg_id bigint DEFAULT NULL::bigint,
  p_plan_id uuid DEFAULT NULL::uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_profile RECORD;
  v_plan RECORD;
  v_referrer RECORD;
  v_existing RECORD;
  v_referral RECORD;
  v_referral_bonus numeric;
  v_bonus_exists RECORD;
  v_expires_at timestamptz;
BEGIN
  SELECT * INTO v_profile FROM profiles WHERE id = p_profile_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('error', 'Profile not found');
  END IF;

  IF p_tg_id IS NOT NULL AND v_profile.tg_id != p_tg_id THEN
    RETURN jsonb_build_object('error', 'Access denied');
  END IF;

  IF p_plan_id IS NOT NULL THEN
    SELECT * INTO v_plan FROM investment_plans WHERE id = p_plan_id AND is_active = true;
    IF NOT FOUND THEN
      RETURN jsonb_build_object('error', 'Plan not found');
    END IF;
    IF p_amount < v_plan.price THEN
      RETURN jsonb_build_object('error', 'PLAN_AMOUNT_TOO_LOW', 'message', 'The deposit amount is below the selected plan price.');
    END IF;
  END IF;

  SELECT * INTO v_existing FROM deposit_verifications WHERE tx_hash = p_tx_hash;
  IF FOUND AND v_existing.credited THEN
    RETURN jsonb_build_object('error', 'ALREADY_CREDITED', 'message', 'This transaction has already been credited');
  END IF;

  IF p_amount < 5 THEN
    IF v_existing.id IS NOT NULL THEN
      UPDATE deposit_verifications SET status = 'failed', verified_at = now(), credited = false WHERE id = v_existing.id;
    ELSE
      INSERT INTO deposit_verifications (profile_id, tx_hash, token, amount, status, receiving_address, verified_at, credited, plan_id)
      VALUES (p_profile_id, p_tx_hash, p_token, p_amount, 'failed', p_receiving_address, now(), false, p_plan_id);
    END IF;
    RETURN jsonb_build_object('error', 'DEPOSIT_BELOW_MINIMUM', 'message', 'Minimum deposit is 5 TON. Deposits below 5 TON are not credited.', 'minimum', 5);
  END IF;

  IF v_existing.id IS NOT NULL THEN
    UPDATE deposit_verifications SET status = 'confirmed', verified_at = now(), credited = true, plan_id = p_plan_id WHERE id = v_existing.id;
  ELSE
    INSERT INTO deposit_verifications (profile_id, tx_hash, token, amount, status, receiving_address, verified_at, credited, plan_id)
    VALUES (p_profile_id, p_tx_hash, p_token, p_amount, 'confirmed', p_receiving_address, now(), true, p_plan_id);
  END IF;

  UPDATE profiles
  SET total_deposited = total_deposited + p_amount,
      verified_deposit = true
  WHERE id = p_profile_id;

  IF p_plan_id IS NULL THEN
    UPDATE profiles SET ton_balance = ton_balance + p_amount WHERE id = p_profile_id;
    INSERT INTO transactions (profile_id, type, amount, status, description, tx_hash, token)
    VALUES (p_profile_id, 'deposit', p_amount, 'completed', 'Verified TON deposit', p_tx_hash, p_token);
  ELSE
    IF v_plan.duration_days > 0 THEN
      v_expires_at := now() + (v_plan.duration_days || ' days')::interval;
    ELSE
      v_expires_at := NULL;
    END IF;

    UPDATE profiles SET plan_id = p_plan_id WHERE id = p_profile_id;
    INSERT INTO user_plans (profile_id, plan_id, amount_paid, mining_rate, expires_at)
    VALUES (p_profile_id, p_plan_id, v_plan.price, v_plan.mining_rate, v_expires_at);
    INSERT INTO transactions (profile_id, type, amount, status, description, tx_hash, token)
    VALUES (p_profile_id, 'deposit', 0, 'completed', 'Activated plan via TON: ' || v_plan.name, p_tx_hash, p_token);
  END IF;

  SELECT * INTO v_referral FROM referrals WHERE referred_id = p_profile_id LIMIT 1;
  IF FOUND THEN
    SELECT * INTO v_bonus_exists FROM deposit_referral_bonuses WHERE deposit_tx_hash = p_tx_hash;
    IF NOT FOUND THEN
      SELECT * INTO v_referrer FROM profiles WHERE id = v_referral.referrer_id FOR UPDATE;
      IF FOUND THEN
        v_referral_bonus := p_amount * 0.15;
        UPDATE profiles SET ton_balance = ton_balance + v_referral_bonus WHERE id = v_referrer.id;
        INSERT INTO transactions (profile_id, type, amount, status, description, token)
        VALUES (v_referrer.id, 'referral', v_referral_bonus, 'completed', '15% referral bonus from deposit', 'TON');
        INSERT INTO deposit_referral_bonuses (deposit_tx_hash, referrer_id, referred_id, deposit_amount, bonus_amount)
        VALUES (p_tx_hash, v_referrer.id, p_profile_id, p_amount, v_referral_bonus);
        UPDATE referrals SET bonus_paid = true WHERE id = v_referral.id;
      END IF;
    END IF;
  END IF;

  RETURN jsonb_build_object('success', true, 'amount', p_amount, 'token', p_token, 'plan', CASE WHEN p_plan_id IS NULL THEN NULL ELSE v_plan.name END);
END;
$function$;
