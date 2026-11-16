/*
# Enforce one active wallet per Telegram account

1. Purpose
- Prevent one TON wallet address from being connected to multiple profiles.
- Allow a profile to disconnect its wallet and connect a different wallet.
- Keep the rule enforced on the server so direct browser requests cannot bypass it.

2. Modified functions
- `connect_wallet(uuid, text, bigint)`
  - Verifies the Telegram ID belongs to the profile.
  - Canonicalizes the raw TON address for comparison.
  - Serializes checks for the same wallet address to prevent concurrent duplicate connections.
  - Returns a safe wallet-already-in-use response when another profile owns it.
  - Allows the same profile to reconnect the same wallet or replace it with another available wallet.
- `disconnect_wallet(uuid, bigint)`
  - Verifies profile ownership.
  - Clears the profile wallet and its current wallet connection record.

3. Security changes
- Removes direct anonymous and authenticated UPDATE access to `profiles.wallet_address`.
- Removes direct anonymous and authenticated INSERT, UPDATE, and DELETE access to `wallet_connections`.
- Wallet changes must go through the ownership-checked server functions.

4. Data safety
- No existing profile or wallet record is deleted by this migration.
- Existing duplicate wallet assignments are preserved; new connections are blocked whenever another profile already has the address.
*/

REVOKE UPDATE (wallet_address) ON TABLE public.profiles FROM anon, authenticated;
REVOKE INSERT, UPDATE, DELETE ON TABLE public.wallet_connections FROM anon, authenticated;

CREATE OR REPLACE FUNCTION public.connect_wallet(
  p_profile_id uuid,
  p_wallet_address text,
  p_tg_id bigint
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_wallet_address text := lower(btrim(p_wallet_address));
  v_existing_profile_id uuid;
BEGIN
  IF v_wallet_address = '' THEN
    RETURN jsonb_build_object('error', 'INVALID_WALLET', 'message', 'Wallet address is required');
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.profiles
    WHERE id = p_profile_id AND tg_id = p_tg_id
  ) THEN
    RETURN jsonb_build_object('error', 'PROFILE_NOT_FOUND');
  END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended(v_wallet_address, 0));

  SELECT id INTO v_existing_profile_id
  FROM public.profiles
  WHERE lower(btrim(wallet_address)) = v_wallet_address
    AND id <> p_profile_id
  LIMIT 1;

  IF v_existing_profile_id IS NOT NULL THEN
    RETURN jsonb_build_object(
      'error', 'WALLET_ALREADY_CONNECTED',
      'message', 'This wallet is already connected to another account'
    );
  END IF;

  UPDATE public.profiles
  SET wallet_address = v_wallet_address
  WHERE id = p_profile_id;

  INSERT INTO public.wallet_connections (profile_id, wallet_address, wallet_type)
  VALUES (p_profile_id, v_wallet_address, 'ton')
  ON CONFLICT (profile_id)
  DO UPDATE SET wallet_address = EXCLUDED.wallet_address,
                wallet_type = EXCLUDED.wallet_type,
                connected_at = now();

  RETURN jsonb_build_object('success', true);
END;
$function$;

CREATE OR REPLACE FUNCTION public.disconnect_wallet(
  p_profile_id uuid,
  p_tg_id bigint
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM public.profiles
    WHERE id = p_profile_id AND tg_id = p_tg_id
  ) THEN
    RETURN jsonb_build_object('error', 'PROFILE_NOT_FOUND');
  END IF;

  UPDATE public.profiles
  SET wallet_address = NULL
  WHERE id = p_profile_id;

  DELETE FROM public.wallet_connections
  WHERE profile_id = p_profile_id;

  RETURN jsonb_build_object('success', true);
END;
$function$;