/*
# Guard empty wallet connection requests

1. Purpose
- Return a safe validation response when a wallet connection request has no address.

2. Modified function
- `connect_wallet(uuid, text, bigint)` now rejects null, blank, and whitespace-only addresses before locking or comparing them.

3. Security and data safety
- No tables or existing records are changed.
- The Telegram ownership check and one-wallet-per-profile rule remain unchanged.
*/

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
  IF p_wallet_address IS NULL OR btrim(p_wallet_address) = '' THEN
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