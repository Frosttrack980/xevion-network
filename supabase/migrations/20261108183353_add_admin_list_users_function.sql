/*
# Add admin_list_users read function

1. Purpose
- Lets the admin Users list search, sort, and page through ALL registered users, not just the first 200.

2. New function
- `admin_list_users(p_search, p_sort, p_direction, p_limit, p_offset)` returns a JSON object:
  - `total`: number of users matching the search (across all users).
  - `users`: one page of user rows, each with the profile fields plus `plan_name`, `referral_count`, and `referrer`.
- Sort options: `newest` (default), `referrals`, `mnx` (MNX balance), `ton` (TON balance).
- Direction: `desc` (default) or `asc`.
- Search matches username, first name, referral code, or an exact Telegram ID (same rules as before).
- Page size is capped at 200.

3. Security
- Read-only. Changes no tables and no user data.
- Only the server-side service role can run it. Public, anon, and authenticated roles are blocked.

4. Notes
- Ordering always ends with a unique tie-breaker so paging never skips or repeats users.
*/

CREATE OR REPLACE FUNCTION public.admin_list_users(
  p_search text DEFAULT NULL,
  p_sort text DEFAULT 'newest',
  p_direction text DEFAULT 'desc',
  p_limit integer DEFAULT 200,
  p_offset integer DEFAULT 0
)
RETURNS jsonb
LANGUAGE sql
STABLE
SET search_path = public
AS $$
  WITH params AS (
    SELECT
      NULLIF(btrim(p_search), '') AS term,
      '%' || replace(replace(replace(NULLIF(btrim(p_search), ''), '\', '\\'), '%', '\%'), '_', '\_') || '%' AS pattern
  ),
  filtered AS (
    SELECT
      p.*,
      (SELECT count(*) FROM referrals r WHERE r.referrer_id = p.id) AS referral_count
    FROM profiles p
    CROSS JOIN params
    WHERE params.term IS NULL
      OR p.username ILIKE params.pattern
      OR p.first_name ILIKE params.pattern
      OR p.referral_code ILIKE params.pattern
      OR (params.term ~ '^[0-9]{1,18}$' AND p.tg_id = params.term::bigint)
  ),
  sort_keyed AS (
    SELECT
      f.*,
      CASE p_sort
        WHEN 'referrals' THEN f.referral_count::numeric
        WHEN 'mnx' THEN COALESCE(f.balance, 0)
        WHEN 'ton' THEN COALESCE(f.ton_balance, 0)
        ELSE extract(epoch FROM f.created_at)
      END AS sort_value
    FROM filtered f
  ),
  ordered AS (
    SELECT s.*
    FROM sort_keyed s
    ORDER BY
      CASE WHEN p_direction = 'asc' THEN s.sort_value END ASC NULLS LAST,
      CASE WHEN p_direction IS DISTINCT FROM 'asc' THEN s.sort_value END DESC NULLS LAST,
      s.created_at DESC,
      s.id ASC
  ),
  page AS (
    SELECT o.*
    FROM ordered o
    OFFSET GREATEST(COALESCE(p_offset, 0), 0)
    LIMIT LEAST(GREATEST(COALESCE(p_limit, 200), 1), 200)
  )
  SELECT jsonb_build_object(
    'total', (SELECT count(*) FROM filtered),
    'users', COALESCE((
      SELECT jsonb_agg(
        (to_jsonb(pg) - 'sort_value')
        || jsonb_build_object(
          'plan_name', (SELECT ip.name FROM investment_plans ip WHERE ip.id = pg.plan_id),
          'referrer', (
            SELECT jsonb_build_object('id', rp.id, 'username', rp.username, 'first_name', rp.first_name, 'tg_id', rp.tg_id)
            FROM profiles rp WHERE rp.id = pg.referred_by
          )
        )
      )
      FROM page pg
    ), '[]'::jsonb)
  );
$$;

REVOKE EXECUTE ON FUNCTION public.admin_list_users(text, text, text, integer, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_list_users(text, text, text, integer, integer) TO service_role;
