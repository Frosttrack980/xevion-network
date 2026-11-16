/*
# Lock daily reward claims against duplicate concurrent credits

## Summary
The daily reward flow already validates the Telegram profile, prevents a second claim after the date is recorded, updates both balances, advances the streak, and records a transaction. This migration preserves that behavior while making the claim atomic when two requests arrive at nearly the same time.

## Modified Functions
- `public.claim_daily_reward(uuid, bigint)`
  - Locks the matching profile row before checking `last_daily_claim`.
  - Keeps the existing seven-day reward schedule, balance updates, streak handling, and transaction record.

## Security
- The existing Telegram ID ownership check remains required.
- The function remains `SECURITY DEFINER` with `search_path` fixed to `public`.
- No tables, columns, balances, or existing transaction records are deleted or changed.

## Important Notes
1. A second concurrent request now waits for the first claim to finish, then receives `Already claimed today`.
2. Normal one-tap claims keep the same response and reward amounts.
*/

CREATE OR REPLACE FUNCTION public.claim_daily_reward(p_profile_id uuid, p_tg_id bigint)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_profile RECORD;
  v_today date := CURRENT_DATE;
  v_yesterday date := CURRENT_DATE - 1;
  v_streak int;
  v_reward numeric;
BEGIN
  SELECT * INTO v_profile
  FROM profiles
  WHERE id = p_profile_id AND tg_id = p_tg_id
  FOR UPDATE;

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

  v_reward := CASE
    WHEN v_streak = 1 THEN 0.10
    WHEN v_streak = 2 THEN 0.20
    WHEN v_streak = 3 THEN 0.30
    WHEN v_streak = 4 THEN 0.40
    WHEN v_streak = 5 THEN 0.50
    WHEN v_streak = 6 THEN 0.75
    ELSE 1.00
  END;

  UPDATE profiles
  SET balance = balance + v_reward,
      withdrawable_balance = withdrawable_balance + v_reward,
      daily_streak = v_streak,
      last_daily_claim = v_today
  WHERE id = p_profile_id;

  INSERT INTO transactions (profile_id, type, amount, status, description)
  VALUES (p_profile_id, 'daily', v_reward, 'completed', 'Daily reward - Day ' || v_streak);

  RETURN jsonb_build_object('success', true, 'reward', v_reward, 'streak', v_streak);
END;
$function$;
