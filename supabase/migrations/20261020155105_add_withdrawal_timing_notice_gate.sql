/*
# Gate withdrawal timing messaging behind a paid-member request

## Summary
The app must not promise a withdrawal completion time before a paid member has successfully submitted a withdrawal request. This migration adds a read-only server function that returns only whether the app-wide timing message is ready to be shown.

## Modified Functions
- `public.get_withdrawal_timing_notice(bigint)`
  - Verifies that the requesting Telegram profile exists.
  - Returns `true` only after a paid member has a non-rejected withdrawal request.
  - Treats a member as paid when their profile has a verified deposit or a positive total deposited amount.
  - Returns no profile IDs, wallet addresses, amounts, or other member details.

## Security
- The function is `SECURITY DEFINER` with a fixed `public` search path.
- Direct execution is revoked from `public`, `anon`, and `authenticated`; the verified Telegram RPC proxy is the only application path that calls it.
- No tables, columns, balances, withdrawal requests, or existing history are changed.

## Important Notes
1. Pending, approved, and paid requests count as successfully submitted; rejected requests do not.
2. The result is a single boolean used only to decide whether timing language may be displayed.
3. The gate is app-wide and remains enabled once a qualifying request exists.
*/

CREATE OR REPLACE FUNCTION public.get_withdrawal_timing_notice(p_tg_id bigint)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM public.profiles
    WHERE tg_id = p_tg_id
  ) THEN
    RETURN false;
  END IF;

  RETURN EXISTS (
    SELECT 1
    FROM public.withdrawal_requests wr
    JOIN public.profiles p ON p.id = wr.profile_id
    WHERE (p.verified_deposit = true OR p.total_deposited > 0)
      AND wr.status IN ('pending', 'approved', 'paid')
  );
END;
$function$;

REVOKE EXECUTE ON FUNCTION public.get_withdrawal_timing_notice(bigint) FROM public, anon, authenticated;
