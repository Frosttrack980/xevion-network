/*
# Dynamic withdrawal minimum and per-user free-withdrawal overrides

1. Modified tables
- `withdrawal_settings`: adds `minimum_withdrawal_ton`, the live TON minimum used by server validation and displays.
- `profiles`: adds nullable `free_withdrawal_override`; NULL means the user inherits the current global setting, while TRUE/FALSE is an admin override.

2. Behavior
- The minimum withdrawal defaults to 10 TON and can be changed by the admin without a frontend redeployment.
- New and existing users with NULL override inherit the current global free-withdrawal setting.
- An individual user can be explicitly enabled or disabled by an admin.
- Withdrawal eligibility requires both the global setting and the user's effective setting to be ON; otherwise the normal deposit requirement applies.

3. Modified functions
- `request_withdrawal`: reads the live minimum and effective per-user free-withdrawal setting inside the server-side transaction path.

4. Security
- No direct client write access is added to privileged settings or profile controls.
- Existing service-role admin edge functions remain the only write path.

5. Important notes
- No balances, deposits, withdrawal records, or historical settings are changed.
- NULL overrides are intentionally preserved when the global setting changes.
*/

ALTER TABLE public.withdrawal_settings
  ADD COLUMN IF NOT EXISTS minimum_withdrawal_ton numeric NOT NULL DEFAULT 10;

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS free_withdrawal_override boolean NULL;

ALTER TABLE public.withdrawal_settings
  DROP CONSTRAINT IF EXISTS withdrawal_settings_minimum_withdrawal_ton_check;
ALTER TABLE public.withdrawal_settings
  ADD CONSTRAINT withdrawal_settings_minimum_withdrawal_ton_check CHECK (minimum_withdrawal_ton > 0);

CREATE OR REPLACE FUNCTION public.request_withdrawal(p_profile_id uuid, p_amount numeric, p_wallet text, p_tg_id bigint)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_profile RECORD;
  v_today date := CURRENT_DATE;
  v_today_count int;
  v_request_id uuid;
  v_wallet text := btrim(COALESCE(p_wallet, ''));
  v_free_withdrawal_enabled boolean;
  v_min_withdrawal numeric;
BEGIN
  SELECT * INTO v_profile
  FROM profiles
  WHERE id = p_profile_id AND tg_id = p_tg_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('error', 'Profile not found');
  END IF;

  SELECT COALESCE(ws.free_withdrawal_enabled, false), COALESCE(ws.minimum_withdrawal_ton, 10)
  INTO v_free_withdrawal_enabled, v_min_withdrawal
  FROM withdrawal_settings ws
  WHERE ws.id = 1;

  IF NOT v_free_withdrawal_enabled OR v_profile.free_withdrawal_override IS NOT TRUE THEN
    IF v_profile.verified_deposit = false OR v_profile.total_deposited = 0 THEN
      RETURN jsonb_build_object('error', 'FREE_MEMBER_BLOCKED');
    END IF;
  END IF;

  IF p_amount <= 0 THEN
    RETURN jsonb_build_object('error', 'Amount must be positive');
  END IF;

  IF p_amount < v_min_withdrawal THEN
    RETURN jsonb_build_object('error', 'MINIMUM_WITHDRAWAL', 'min', v_min_withdrawal);
  END IF;

  IF v_wallet = '' THEN
    RETURN jsonb_build_object('error', 'Wallet address required');
  END IF;

  IF v_profile.wallet_address IS NULL OR v_wallet <> v_profile.wallet_address THEN
    RETURN jsonb_build_object('error', 'Wallet address must match your connected wallet');
  END IF;

  IF p_amount > v_profile.ton_balance OR p_amount > v_profile.eligible_ton THEN
    RETURN jsonb_build_object('error', 'Amount exceeds withdrawable balance', 'withdrawable', LEAST(v_profile.ton_balance, v_profile.eligible_ton));
  END IF;

  SELECT COUNT(*) INTO v_today_count
  FROM withdrawal_requests
  WHERE profile_id = p_profile_id AND created_at::date = v_today AND status <> 'rejected';

  IF v_today_count >= 1 THEN
    RETURN jsonb_build_object('error', 'You can only make one withdrawal request per day');
  END IF;

  INSERT INTO withdrawal_requests (profile_id, amount, wallet_address, token, status)
  VALUES (p_profile_id, p_amount, v_wallet, 'TON', 'pending')
  RETURNING id INTO v_request_id;

  UPDATE profiles
  SET ton_balance = ton_balance - p_amount, eligible_ton = eligible_ton - p_amount
  WHERE id = p_profile_id;

  INSERT INTO transactions (profile_id, type, amount, status, description)
  VALUES (p_profile_id, 'withdraw', -p_amount, 'pending', 'Withdrawal request');

  INSERT INTO notifications (profile_id, title, message, type, event_key, withdrawal_request_id, delivery_channel)
  VALUES (p_profile_id, '📥 Withdrawal Request Received', 'Your withdrawal request has been submitted successfully and is awaiting review by our team.' || E'\n\n' || '⏳ Your withdrawal is expected to be processed within 24 hours.' || E'\n\n' || '📩 We''ll notify you once your payment has been sent.' || E'\n' || '— Mintrix Team', 'withdrawal', 'withdrawal:' || v_request_id::text || ':received', v_request_id, 'both')
  ON CONFLICT (event_key) WHERE event_key IS NOT NULL DO NOTHING;

  RETURN jsonb_build_object('success', true, 'request_id', v_request_id);
END;
$function$;
