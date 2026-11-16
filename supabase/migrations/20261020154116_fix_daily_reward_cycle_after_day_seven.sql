/*
# Repeat the daily reward schedule every seven claims

## Summary
The daily reward screen presents a seven-day cycle, but the server was using the full consecutive streak when selecting the reward. As a result, Day 8 and every later day fell into the fallback branch and received 1.00 MNX instead of restarting at the Day 1 reward.

## Modified Functions
- `public.claim_daily_reward(uuid, bigint)`
  - Keeps the full `daily_streak` value so the user’s consecutive streak remains accurate.
  - Calculates a separate `reward_day` from 1 through 7 using the streak modulo seven.
  - Applies the existing reward schedule to `reward_day`: 0.10, 0.20, 0.30, 0.40, 0.50, 0.75, and 1.00 MNX.
  - Records the repeating reward day in the transaction description.
  - Returns both the full streak and the repeating reward day to the app.

## Security
- Preserves Telegram ID verification using `p_tg_id`.
- Preserves the row lock that prevents duplicate simultaneous claims.
- Preserves the `SECURITY DEFINER` function and locked `public` search path.
- No tables, columns, balances, or existing transaction rows are deleted or changed.

## Important Notes
1. A user on their 8th consecutive claim keeps a streak of 8 but receives the Day 1 reward of 0.10 MNX.
2. A user on their 14th consecutive claim receives the Day 7 reward of 1.00 MNX.
3. Existing incorrectly credited claims are not changed retroactively; this fixes future claims.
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
  v_reward_day int;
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

  v_reward_day := ((v_streak - 1) % 7) + 1;

  v_reward := CASE
    WHEN v_reward_day = 1 THEN 0.10
    WHEN v_reward_day = 2 THEN 0.20
    WHEN v_reward_day = 3 THEN 0.30
    WHEN v_reward_day = 4 THEN 0.40
    WHEN v_reward_day = 5 THEN 0.50
    WHEN v_reward_day = 6 THEN 0.75
    ELSE 1.00
  END;

  UPDATE profiles
  SET balance = balance + v_reward,
      withdrawable_balance = withdrawable_balance + v_reward,
      daily_streak = v_streak,
      last_daily_claim = v_today
  WHERE id = p_profile_id;

  INSERT INTO transactions (profile_id, type, amount, status, description)
  VALUES (p_profile_id, 'daily', v_reward, 'completed', 'Daily reward - Day ' || v_reward_day);

  RETURN jsonb_build_object(
    'success', true,
    'reward', v_reward,
    'streak', v_streak,
    'reward_day', v_reward_day
  );
END;
$function$;
