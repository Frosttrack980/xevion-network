/*
# Add disconnect_wallet function

## Problem
When a user disconnects their TON wallet via TON Connect, the wallet_address
stored in profiles is never cleared. This means claim_mining continues to see
a non-null wallet_address and keeps crediting mining earnings even though the
wallet is no longer connected.

## Solution
Add a `disconnect_wallet(p_profile_id, p_tg_id)` SECURITY DEFINER function
that sets `profiles.wallet_address = NULL` after verifying caller ownership
via tg_id — the same pattern used by all other user-facing functions.

## Security
- SECURITY DEFINER with locked search_path
- Verifies tg_id ownership before clearing the wallet address
- EXECUTE granted to anon (no-auth Telegram Mini App)
*/

CREATE OR REPLACE FUNCTION public.disconnect_wallet(p_profile_id uuid, p_tg_id bigint)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
BEGIN
  PERFORM 1 FROM profiles WHERE id = p_profile_id AND tg_id = p_tg_id;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('error', 'Profile not found');
  END IF;

  UPDATE profiles SET wallet_address = NULL WHERE id = p_profile_id;

  RETURN jsonb_build_object('success', true);
END;
$function$;

GRANT EXECUTE ON FUNCTION public.disconnect_wallet TO anon, authenticated;
