/*
# Reset the daily streak after the seventh claim

## Summary
The previous fix correctly repeated the reward amount every seven claims, but it kept the stored streak growing beyond seven. The product behavior requires the entire daily cycle to restart after the seventh consecutive claim, so the visible streak and the reward day must both return to Day 1.

## Modified Functions
- `public.claim_daily_reward(uuid, bigint)`
  - Keeps the streak in the range 1 through 7.
  - Continues a consecutive streak from the previous day until Day 7.
  - Starts again at Day 1 after a Day 7 claim.
  - Starts again at Day 1 after a missed day.
  - Uses the cycle day directly to select the reward amount.
  - Returns the cycle day as both `streak` and `reward_day`.

## Data Correction
- Existing profiles with a stored `daily_streak` greater than 7 are normalized to the equivalent cycle day from 1 through 7.
- No balances, transactions, claim dates, or user history are changed.

## Security
- Preserves Telegram ID verification using `p_tg_id`.
- Preserves the row lock that prevents duplicate simultaneous claims.
- Preserves the `SECURITY DEFINER` function and locked `public` search path.
- No tables or columns are deleted or altered.

## Important Notes
1. Day 1 through Day 7 continue to award 0.10, 0.20, 0.30, 0.40, 0.50, 0.75, and 1.00 MNX.
2. The claim after Day 7 stores and displays Day 1 again.
3. Existing historical transactions remain unchanged; only the current streak value is normalized.
*/

UPDATE public.profiles
SET daily_streak = ((daily_streak - 1) % 7) + 1
WHERE daily_streak > 7;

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

  IF v_profile.last_daily_claim = v_yesterday AND v_profile.daily_streak < 7 THEN
    v_streak := v_profile.daily_streak + 1;
  ELSE
    v_streak := 1;
  END IF;

  v_reward := CASE v_streak
    WHEN 1 THEN 0.10
    WHEN 2 THEN 0.20
    WHEN 3 THEN 0.30
    WHEN 4 THEN 0.40
    WHEN 5 THEN 0.50
    WHEN 6 THEN 0.75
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

  RETURN jsonb_build_object(
    'success', true,
    'reward', v_reward,
    'streak', v_streak,
    'reward_day', v_streak
  );
END;
$function$;
