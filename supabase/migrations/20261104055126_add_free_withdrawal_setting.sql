/*
# Add admin-controlled Free Withdrawal setting

1. New Tables
- `withdrawal_settings`: singleton row (id = 1) holding `free_withdrawal_enabled` (boolean, default false), `updated_at`, and `updated_by`.

2. Behavior
- OFF (default): the existing deposit requirement applies to withdrawals exactly as before.
- ON: members without a deposit can submit withdrawals. The 10 TON minimum, fees, approval, processing, and notifications are unchanged.
- The setting is enforced inside `request_withdrawal`, so it applies to every new withdrawal request immediately.

3. Modified Functions
- `request_withdrawal`: the deposit gate is skipped only when the setting is ON. All other logic is copied unchanged.

4. Security
- RLS enabled on `withdrawal_settings`.
- anon and authenticated may only SELECT the row, so the app can show the current status. The value is not sensitive.
- Only service_role can update the setting, through the admin edge function.

5. Important Notes
- The setting is seeded to OFF, so existing withdrawal behavior does not change until an admin turns it on.
- No existing withdrawal, balance, or deposit records are modified.
*/

CREATE TABLE IF NOT EXISTS withdrawal_settings (
  id integer PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  free_withdrawal_enabled boolean NOT NULL DEFAULT false,
  updated_at timestamptz DEFAULT now(),
  updated_by text
);

ALTER TABLE withdrawal_settings ENABLE ROW LEVEL SECURITY;

INSERT INTO withdrawal_settings (id, free_withdrawal_enabled, updated_by)
VALUES (1, false, 'migration')
ON CONFLICT (id) DO NOTHING;

GRANT SELECT ON withdrawal_settings TO anon, authenticated;
GRANT SELECT, UPDATE ON withdrawal_settings TO service_role;

DROP POLICY IF EXISTS "public_read_withdrawal_settings" ON withdrawal_settings;
CREATE POLICY "public_read_withdrawal_settings"
ON withdrawal_settings FOR SELECT
TO anon, authenticated USING (true);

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
BEGIN
SELECT * INTO v_profile
FROM profiles
WHERE id = p_profile_id AND tg_id = p_tg_id
FOR UPDATE;

IF NOT FOUND THEN
RETURN jsonb_build_object('error', 'Profile not found');
END IF;

SELECT COALESCE((SELECT free_withdrawal_enabled FROM withdrawal_settings WHERE id = 1), false)
INTO v_free_withdrawal_enabled;

IF NOT v_free_withdrawal_enabled AND (v_profile.verified_deposit = false OR v_profile.total_deposited = 0) THEN
RETURN jsonb_build_object('error', 'FREE_MEMBER_BLOCKED');
END IF;

IF p_amount <= 0 THEN
RETURN jsonb_build_object('error', 'Amount must be positive');
END IF;

IF p_amount < 10 THEN
RETURN jsonb_build_object('error', 'Minimum withdrawal is 10 TON');
END IF;

IF v_wallet = '' THEN
RETURN jsonb_build_object('error', 'Wallet address required');
END IF;

IF v_profile.wallet_address IS NULL OR v_wallet <> v_profile.wallet_address THEN
RETURN jsonb_build_object('error', 'Wallet address must match your connected wallet');
END IF;

IF p_amount > v_profile.ton_balance OR p_amount > v_profile.eligible_ton THEN
RETURN jsonb_build_object(
'error', 'Amount exceeds withdrawable balance',
'withdrawable', LEAST(v_profile.ton_balance, v_profile.eligible_ton)
);
END IF;

SELECT COUNT(*) INTO v_today_count
FROM withdrawal_requests
WHERE profile_id = p_profile_id
AND created_at::date = v_today
AND status <> 'rejected';

IF v_today_count >= 1 THEN
RETURN jsonb_build_object('error', 'You can only make one withdrawal request per day');
END IF;

INSERT INTO withdrawal_requests (profile_id, amount, wallet_address, token, status)
VALUES (p_profile_id, p_amount, v_wallet, 'TON', 'pending')
RETURNING id INTO v_request_id;

UPDATE profiles
SET ton_balance = ton_balance - p_amount,
eligible_ton = eligible_ton - p_amount
WHERE id = p_profile_id;

INSERT INTO transactions (profile_id, type, amount, status, description)
VALUES (p_profile_id, 'withdraw', -p_amount, 'pending', 'Withdrawal request');

INSERT INTO notifications (
profile_id,
title,
message,
type,
event_key,
withdrawal_request_id,
delivery_channel
)
VALUES (
p_profile_id,
'📥 Withdrawal Request Received',
'Your withdrawal request has been submitted successfully and is awaiting review by our team.' || E'\n\n' ||
'⏳ Your withdrawal is expected to be processed within 24 hours.' || E'\n\n' ||
'📩 We''ll notify you once your payment has been sent.' || E'\n' ||
'— Mintrix Team',
'withdrawal',
'withdrawal:' || v_request_id::text || ':received',
v_request_id,
'both'
)
ON CONFLICT (event_key) WHERE event_key IS NOT NULL DO NOTHING;

RETURN jsonb_build_object('success', true, 'request_id', v_request_id);
END;
$function$;
