/*
# Withdrawable balance = earnings only, not deposits

## Summary
Users should only be able to withdraw earned tokens (mining, referrals, tasks, daily rewards, spins) 
— not the TON they deposited. The deposit amount stays in the balance for plan purchases and mining 
but is NOT withdrawable.

## Changes

### 1. credit_verified_deposit — no longer adds to withdrawable_balance
- Deposits increase `balance` and `total_deposited` but NOT `withdrawable_balance`.
- Referral bonuses (15%) still go to both `balance` and `withdrawable_balance` since they are earnings.

### 2. claim_mining — adds to withdrawable_balance
- Mining earnings now also increment `withdrawable_balance` (they are earned, not deposited).

### 3. claim_daily_reward — adds to withdrawable_balance
- Daily reward earnings now increment `withdrawable_balance`.

### 4. process_spin — adds to withdrawable_balance
- Spin wheel earnings now increment `withdrawable_balance`.

### 5. complete_task — adds to withdrawable_balance
- Task completion rewards now increment `withdrawable_balance`.

### 6. request_withdrawal — checks withdrawable_balance instead of balance
- The withdrawal amount is capped by `withdrawable_balance`, not `balance`.
- This means users cannot withdraw their deposited TON, only their earnings.

### 7. purchase_plan — does not touch withdrawable_balance
- Plan purchases deduct from `balance` only. They never added to `withdrawable_balance` before, 
  but we need to make sure the `withdrawable_balance` column is not affected.

### 8. Recalculate withdrawable_balance for all existing profiles
- Rebuilds `withdrawable_balance` from transaction history: sum of all earning-type 
  transactions (mining, referral, daily, spin, task) minus any completed withdrawals.

## Important Notes
1. `balance` = total MNX (deposits + earnings - withdrawals - plan purchases)
2. `withdrawable_balance` = earnings only (mining + referrals + tasks + daily + spins - withdrawals)
3. Users can withdraw up to `withdrawable_balance`, not `balance`
4. Deposit amounts remain in balance for plan purchases but are locked from withdrawal
*/
-- 1. credit_verified_deposit: deposits no longer add to withdrawable_balance
CREATE OR REPLACE FUNCTION public.credit_verified_deposit(
  p_profile_id uuid,
  p_tx_hash text,
  p_token text,
  p_amount numeric,
  p_receiving_address text
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
AS $function$
DECLARE
  v_profile RECORD;
  v_referrer RECORD;
  v_existing RECORD;
  v_referral RECORD;
  v_referral_bonus numeric;
  v_bonus_exists RECORD;
BEGIN
  SELECT * INTO v_existing FROM deposit_verifications WHERE tx_hash = p_tx_hash;
  IF FOUND AND v_existing.credited THEN
    RETURN jsonb_build_object('error', 'ALREADY_CREDITED', 'message', 'This transaction has already been credited');
  END IF;

  SELECT * INTO v_profile FROM profiles WHERE id = p_profile_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('error', 'Profile not found');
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

        -- Referrer gets bonus in both balance AND withdrawable_balance (it's earnings)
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
$function$;

-- 2. claim_mining: add earnings to withdrawable_balance
CREATE OR REPLACE FUNCTION public.claim_mining(
  p_profile_id uuid
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
AS $function$
DECLARE
  v_profile RECORD;
  v_plan RECORD;
  v_elapsed_hours numeric;
  v_earned numeric;
  v_now timestamptz := now();
BEGIN
  SELECT * INTO v_profile FROM profiles WHERE id = p_profile_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('error', 'Profile not found');
  END IF;

  IF v_profile.wallet_address IS NULL THEN
    RETURN jsonb_build_object('error', 'WALLET_REQUIRED', 'message', 'Connect your TON wallet to start mining');
  END IF;

  SELECT * INTO v_plan FROM investment_plans WHERE id = v_profile.plan_id AND is_active = true;
  IF NOT FOUND THEN
    SELECT * INTO v_plan FROM investment_plans WHERE sort_order = 0 LIMIT 1;
  END IF;

  v_elapsed_hours := EXTRACT(EPOCH FROM (v_now - COALESCE(v_profile.last_mine_at, v_profile.created_at))) / 3600.0;
  IF v_elapsed_hours > 24 THEN
    v_elapsed_hours := 24;
  END IF;

  v_earned := v_plan.mining_rate * v_elapsed_hours;

  IF v_earned > 0 THEN
    UPDATE profiles
    SET balance = balance + v_earned,
        total_mined = total_mined + v_earned,
        withdrawable_balance = withdrawable_balance + v_earned,
        last_mine_at = v_now
    WHERE id = p_profile_id;

    RETURN jsonb_build_object('success', true, 'earned', v_earned, 'rate', v_plan.mining_rate);
  END IF;

  RETURN jsonb_build_object('success', true, 'earned', 0, 'rate', v_plan.mining_rate);
END;
$function$;

-- 3. claim_daily_reward: add earnings to withdrawable_balance
CREATE OR REPLACE FUNCTION public.claim_daily_reward(p_profile_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
AS $function$
DECLARE
  v_profile RECORD;
  v_today date := CURRENT_DATE;
  v_yesterday date := CURRENT_DATE - 1;
  v_streak int;
  v_reward numeric;
BEGIN
  SELECT * INTO v_profile FROM profiles WHERE id = p_profile_id;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('error', 'Profile not found');
  END IF;

  IF v_profile.last_daily_claim = v_today THEN
    RETURN jsonb_build_object('error', 'Already claimed today');
  END IF;

  IF v_profile.last_daily_claim = v_yesterday THEN
    v_streak := v_profile.daily_streak + 1;
  ELSE
    v_streak := 1;
  END IF;

  v_reward := LEAST(0.10 * v_streak, 1.00);

  UPDATE profiles
  SET balance = balance + v_reward,
      withdrawable_balance = withdrawable_balance + v_reward,
      daily_streak = v_streak,
      last_daily_claim = v_today
  WHERE id = p_profile_id;

  INSERT INTO transactions (profile_id, type, amount, status, description)
  VALUES (p_profile_id, 'daily', v_reward, 'completed', 'Daily login reward - Day ' || v_streak);

  RETURN jsonb_build_object('reward', v_reward, 'streak', v_streak);
END;
$function$;

-- 4. process_spin: add earnings to withdrawable_balance
CREATE OR REPLACE FUNCTION public.process_spin(p_profile_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
AS $function$
DECLARE
  v_profile RECORD;
  v_today date := CURRENT_DATE;
  v_prize numeric;
  v_segments numeric[] := ARRAY[0, 0.05, 0.10, 0.25, 0.50, 0.10, 0.05, 0.02];
  v_idx int;
BEGIN
  SELECT * INTO v_profile FROM profiles WHERE id = p_profile_id;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('error', 'Profile not found');
  END IF;

  IF v_profile.last_spin_at = v_today THEN
    RETURN jsonb_build_object('error', 'Already spun today');
  END IF;

  v_idx := floor(random() * array_length(v_segments, 1))::int + 1;
  v_prize := v_segments[v_idx];

  UPDATE profiles
  SET balance = balance + v_prize,
      withdrawable_balance = withdrawable_balance + v_prize,
      last_spin_at = v_today,
      spin_count = spin_count + 1
  WHERE id = p_profile_id;

  IF v_prize > 0 THEN
    INSERT INTO transactions (profile_id, type, amount, status, description)
    VALUES (p_profile_id, 'spin', v_prize, 'completed', 'Spin wheel reward');
  END IF;

  RETURN jsonb_build_object('prize', v_prize, 'index', v_idx - 1);
END;
$function$;

-- 5. complete_task: add earnings to withdrawable_balance
CREATE OR REPLACE FUNCTION public.complete_task(p_profile_id uuid, p_task_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
AS $function$
DECLARE
  v_task RECORD;
  v_exists boolean;
BEGIN
  SELECT * INTO v_task FROM tasks WHERE id = p_task_id AND is_active = true;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('error', 'Task not found');
  END IF;

  SELECT EXISTS(
    SELECT 1 FROM task_completions
    WHERE profile_id = p_profile_id AND task_id = p_task_id
  ) INTO v_exists;

  IF v_exists THEN
    RETURN jsonb_build_object('error', 'Task already completed');
  END IF;

  INSERT INTO task_completions (profile_id, task_id) VALUES (p_profile_id, p_task_id);

  UPDATE profiles 
  SET balance = balance + v_task.reward,
      withdrawable_balance = withdrawable_balance + v_task.reward
  WHERE id = p_profile_id;

  INSERT INTO transactions (profile_id, type, amount, status, description)
  VALUES (p_profile_id, 'task', v_task.reward, 'completed', 'Task: ' || v_task.title);

  RETURN jsonb_build_object('reward', v_task.reward);
END;
$function$;

-- 6. request_withdrawal: check withdrawable_balance, not total balance
CREATE OR REPLACE FUNCTION public.request_withdrawal(
  p_profile_id uuid,
  p_amount numeric,
  p_wallet text
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
AS $function$
DECLARE
  v_profile RECORD;
  v_min_withdrawal numeric := 10.0;
BEGIN
  SELECT * INTO v_profile FROM profiles WHERE id = p_profile_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('error', 'Profile not found');
  END IF;

  -- Only paid members (verified deposit) can withdraw
  IF v_profile.total_deposited = 0 AND NOT v_profile.verified_deposit THEN
    RETURN jsonb_build_object(
      'error', 'FREE_MEMBER_BLOCKED',
      'message', 'Free members cannot withdraw mining earnings. Deposit to unlock withdrawals, boost mining speed, and earn 15% referral bonuses on every deposit your referrals make.'
    );
  END IF;

  IF p_amount < v_min_withdrawal THEN
    RETURN jsonb_build_object('error', 'Minimum withdrawal is 10 MNX', 'min', v_min_withdrawal);
  END IF;

  -- Check withdrawable balance (earnings only, not deposits)
  IF v_profile.withdrawable_balance < p_amount THEN
    RETURN jsonb_build_object(
      'error', 'You can only withdraw earned tokens (mining, referrals, tasks, rewards). Your deposit amount is not withdrawable.',
      'withdrawable', v_profile.withdrawable_balance
    );
  END IF;

  -- Deduct from both balance and withdrawable_balance
  UPDATE profiles
  SET balance = balance - p_amount,
      withdrawable_balance = withdrawable_balance - p_amount
  WHERE id = p_profile_id;

  INSERT INTO withdrawal_requests (profile_id, amount, wallet_address, token, status)
  VALUES (p_profile_id, p_amount, p_wallet, 'TON', 'pending');

  INSERT INTO transactions (profile_id, type, amount, status, description, token)
  VALUES (p_profile_id, 'withdraw', -p_amount, 'pending', 'Withdrawal request to ' || p_wallet, 'TON');

  RETURN jsonb_build_object('success', true, 'message', 'Your withdrawal is under review and will be sent within 24 hours.');
END;
$function$;

-- 7. Recalculate withdrawable_balance for all existing profiles from transaction history
-- withdrawable = sum of earnings (mining, referral, daily, spin, task) - sum of withdrawals
UPDATE profiles p
SET withdrawable_balance = COALESCE(
  (SELECT COALESCE(sum(amount), 0)
   FROM transactions t
   WHERE t.profile_id = p.id
     AND t.type IN ('mining', 'referral', 'daily', 'spin', 'task')
     AND t.status = 'completed'
  )
  -
  (SELECT COALESCE(sum(abs(amount)), 0)
   FROM transactions t
   WHERE t.profile_id = p.id
     AND t.type = 'withdraw'
     AND t.status IN ('completed', 'pending', 'approved', 'paid')
  ),
  0
);
