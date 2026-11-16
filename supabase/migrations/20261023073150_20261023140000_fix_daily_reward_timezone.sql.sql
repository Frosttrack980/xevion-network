/*
# Fix daily reward calendar timezone

1. Purpose
- Daily rewards must use one consistent calendar day for both the server and the app.
- The previous function used the database session's UTC date, while the app displayed local time, allowing two rewards to appear on one local date around midnight UTC.

2. Modified database objects
- `public.claim_daily_reward`
- Uses the Asia/Dhaka (UTC+6) calendar date for today and yesterday.
- Keeps the existing one-claim-per-calendar-day guard, streak rules, reward amounts, balance credits, and transaction history.

3. Security
- Keeps the existing SECURITY DEFINER function and fixed `search_path`.
- Keeps profile ownership verification through the supplied Telegram ID.

4. Data safety
- Does not delete or alter existing transactions or balances.
- Future claims use the corrected calendar boundary.
*/

CREATE OR REPLACE FUNCTION public.claim_daily_reward(p_profile_id uuid, p_tg_id bigint)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_profile RECORD;
  v_today date := (now() AT TIME ZONE 'Asia/Dhaka')::date;
  v_yesterday date := ((now() AT TIME ZONE 'Asia/Dhaka')::date - 1);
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
