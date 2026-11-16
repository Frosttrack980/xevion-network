/*
# Reconcile daily streak counters with the corrected calendar

1. Purpose
- Repair stored streak counters that were inflated when daily rewards were checked using UTC dates.
- Use unique daily-reward transaction dates in the app calendar (Asia/Dhaka / UTC+6).

2. Modified data
- `public.profiles.daily_streak` is recalculated from the latest consecutive local claim dates, capped at seven days.
- `public.profiles.last_daily_claim` is aligned to the latest local claim date.
- Existing balances and transaction history are preserved; no reward transactions are deleted or rewritten.

3. Security
- This is a one-time server-side data correction executed by the migration owner.
- No new tables, policies, grants, or public functions are added.

4. Important notes
- Duplicate historical claims on one local date remain visible as an audit trail.
- Future claims are protected by the corrected `claim_daily_reward` calendar boundary.
*/

WITH daily_days AS (
  SELECT DISTINCT
    profile_id,
    (created_at AT TIME ZONE 'Asia/Dhaka')::date AS local_day
  FROM public.transactions
  WHERE type = 'daily'
),
latest_days AS (
  SELECT profile_id, max(local_day) AS latest_day
  FROM daily_days
  GROUP BY profile_id
), streak_values AS (
  SELECT
    latest.profile_id,
    latest.latest_day,
    COALESCE(
      MIN(offsets.day_offset) FILTER (WHERE claimed.local_day IS NULL),
      7
    )::int AS corrected_streak
  FROM latest_days latest
  CROSS JOIN LATERAL generate_series(0, 6) AS offsets(day_offset)
  LEFT JOIN daily_days claimed
    ON claimed.profile_id = latest.profile_id
   AND claimed.local_day = latest.latest_day - offsets.day_offset
  GROUP BY latest.profile_id, latest.latest_day
)
UPDATE public.profiles AS profiles
SET daily_streak = streak_values.corrected_streak,
    last_daily_claim = streak_values.latest_day
FROM streak_values
WHERE profiles.id = streak_values.profile_id;
