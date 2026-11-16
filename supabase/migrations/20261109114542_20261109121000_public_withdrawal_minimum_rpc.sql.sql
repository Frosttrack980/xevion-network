/*
# Public withdrawal minimum read

1. New function
- `get_withdrawal_minimum()`: returns the current `minimum_withdrawal_ton` from `withdrawal_settings`. Safe to expose — it is a public display value, not sensitive.

2. Security
- SECURITY DEFINER, fixed search_path, returns a single numeric. No parameters, no user input.
- Granted to anon and authenticated so the browser client can call it.
*/

CREATE OR REPLACE FUNCTION public.get_withdrawal_minimum()
RETURNS numeric
LANGUAGE sql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
  SELECT COALESCE((SELECT minimum_withdrawal_ton FROM withdrawal_settings WHERE id = 1), 10);
$$;

REVOKE ALL ON FUNCTION public.get_withdrawal_minimum() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_withdrawal_minimum() TO anon, authenticated;
