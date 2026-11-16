/*
# Full withdrawal notification templates with actual data

1. Purpose
- Updates in-app withdrawal notifications to include the full message template with actual amount, wallet address, and transaction hash.
- Titles include the emoji prefixes as specified.
- The "— Mintrix Team" signature is included in the message body; the frontend renders it bold.
- Telegram message templates and all withdrawal processing logic remain unchanged.

2. Modified Functions
- `request_withdrawal` — notification message now includes the actual withdrawal amount.
- `process_withdrawal_admin` — rejection message includes the actual amount; paid message includes amount, recipient wallet, and transaction hash.
- All existing balance checks, status guards, tx-hash requirement, and security-definer execution are preserved.

3. Existing Data
- Existing withdrawal notifications are updated in place with the full template, pulling amount, wallet, and tx_hash from the linked withdrawal_requests row.
- No notification rows or withdrawal records are deleted.
*/

UPDATE public.notifications n
SET title = CASE split_part(n.event_key, ':', 3)
      WHEN 'received' THEN '📥 Withdrawal Request Received'
      WHEN 'rejected' THEN '⚠️ Withdrawal Request Declined'
      WHEN 'paid' THEN '💸 Withdrawal Payment Successful'
      ELSE n.title
    END,
    message = CASE split_part(n.event_key, ':', 3)
      WHEN 'received' THEN
        'Your withdrawal request for ' || wr.amount::text || ' MNX has been submitted successfully and is awaiting review.' || E'\n\n' ||
        '⏳ Your withdrawal is expected to be processed within 24 hours.' || E'\n\n' ||
        '📩 We''ll notify you once your payment has been sent.' || E'\n\n' ||
        '— Mintrix Team'
      WHEN 'rejected' THEN
        'Your withdrawal request for ' || wr.amount::text || ' MNX has been declined after review.' || E'\n\n' ||
        '💬 If you have any questions, please contact Mintrix Support.' || E'\n\n' ||
        '— Mintrix Team'
      WHEN 'paid' THEN
        '🎉 Your withdrawal of ' || wr.amount::text || ' MNX has been processed successfully.' || E'\n\n' ||
        '💰 Recipient Wallet: "' || wr.wallet_address || '"' || E'\n\n' ||
        '🔗 Transaction Hash: "' || COALESCE(wr.tx_hash, 'N/A') || '"' || E'\n\n' ||
        '🙏 Thank you for being part of Mintrix.' || E'\n\n' ||
        '— Mintrix Team'
      ELSE n.message
    END
FROM public.withdrawal_requests wr
WHERE n.event_key ~ '^withdrawal:[0-9a-fA-F-]+:(received|rejected|paid)$'
  AND n.withdrawal_request_id = wr.id;

CREATE OR REPLACE FUNCTION public.request_withdrawal(
  p_profile_id uuid,
  p_amount numeric,
  p_wallet text,
  p_tg_id bigint
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_profile RECORD;
  v_request_id uuid;
  v_min_withdrawal numeric := 0.5;
  v_today date := CURRENT_DATE;
  v_today_count integer;
BEGIN
  SELECT * INTO v_profile
  FROM profiles
  WHERE id = p_profile_id AND tg_id = p_tg_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('error', 'Profile not found');
  END IF;

  IF p_amount <= 0 THEN
    RETURN jsonb_build_object('error', 'Amount must be positive');
  END IF;

  IF p_amount < v_min_withdrawal THEN
    RETURN jsonb_build_object('error', 'Amount is below the minimum withdrawal amount');
  END IF;

  IF v_profile.total_deposited = 0
     AND NOT v_profile.verified_deposit
     AND p_amount > v_min_withdrawal THEN
    RETURN jsonb_build_object(
      'error', 'FREE_MEMBER_BLOCKED',
      'message', 'Free members must make a deposit before making larger withdrawals.'
    );
  END IF;

  IF p_amount > v_profile.withdrawable_balance THEN
    RETURN jsonb_build_object('error', 'Amount exceeds withdrawable balance', 'withdrawable', v_profile.withdrawable_balance);
  END IF;

  SELECT COUNT(*) INTO v_today_count
  FROM withdrawal_requests
  WHERE profile_id = p_profile_id AND created_at::date = v_today;

  IF v_today_count >= 1 THEN
    RETURN jsonb_build_object('error', 'You can only make one withdrawal request per day');
  END IF;

  INSERT INTO withdrawal_requests (profile_id, amount, wallet_address, token, status)
  VALUES (p_profile_id, p_amount, p_wallet, 'TON', 'pending')
  RETURNING id INTO v_request_id;

  UPDATE profiles
  SET balance = balance - p_amount,
      withdrawable_balance = withdrawable_balance - p_amount
  WHERE id = p_profile_id;

  INSERT INTO transactions (profile_id, type, amount, status, description)
  VALUES (p_profile_id, 'withdraw', -p_amount, 'pending', 'Withdrawal request');

  INSERT INTO notifications (profile_id, title, message, type, event_key, withdrawal_request_id)
  VALUES (
    p_profile_id,
    '📥 Withdrawal Request Received',
    'Your withdrawal request for ' || p_amount::text || ' MNX has been submitted successfully and is awaiting review.' || E'\n\n' ||
    '⏳ Your withdrawal is expected to be processed within 24 hours.' || E'\n\n' ||
    '📩 We''ll notify you once your payment has been sent.' || E'\n\n' ||
    '— Mintrix Team',
    'info',
    'withdrawal:' || v_request_id::text || ':received',
    v_request_id
  )
  ON CONFLICT (event_key) WHERE event_key IS NOT NULL DO NOTHING;

  RETURN jsonb_build_object('success', true, 'request_id', v_request_id);
END;
$function$;

CREATE OR REPLACE FUNCTION public.process_withdrawal_admin(
  p_request_id uuid,
  p_action text,
  p_admin_note text DEFAULT NULL,
  p_tx_hash text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_request RECORD;
  v_profile RECORD;
BEGIN
  SELECT * INTO v_request
  FROM withdrawal_requests
  WHERE id = p_request_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('error', 'Withdrawal request not found');
  END IF;

  IF v_request.status != 'pending' AND v_request.status != 'approved' THEN
    RETURN jsonb_build_object('error', 'Request already processed', 'status', v_request.status);
  END IF;

  IF p_action = 'approve' THEN
    UPDATE withdrawal_requests
    SET status = 'approved', admin_note = p_admin_note, processed_at = now()
    WHERE id = p_request_id;

    RETURN jsonb_build_object('success', true, 'status', 'approved');

  ELSIF p_action = 'reject' THEN
    SELECT * INTO v_profile FROM profiles WHERE id = v_request.profile_id FOR UPDATE;

    UPDATE profiles
    SET balance = balance + v_request.amount,
        withdrawable_balance = withdrawable_balance + v_request.amount
    WHERE id = v_request.profile_id;

    UPDATE withdrawal_requests
    SET status = 'rejected', admin_note = p_admin_note, processed_at = now()
    WHERE id = p_request_id;

    UPDATE transactions
    SET status = 'rejected', admin_note = p_admin_note
    WHERE profile_id = v_request.profile_id
      AND type = 'withdraw'
      AND amount = -v_request.amount
      AND status = 'pending';

    INSERT INTO notifications (profile_id, title, message, type, event_key, withdrawal_request_id)
    VALUES (
      v_request.profile_id,
      '⚠️ Withdrawal Request Declined',
      'Your withdrawal request for ' || v_request.amount::text || ' MNX has been declined after review.' || E'\n\n' ||
      '💬 If you have any questions, please contact Mintrix Support.' || E'\n\n' ||
      '— Mintrix Team',
      'info',
      'withdrawal:' || p_request_id::text || ':rejected',
      p_request_id
    )
    ON CONFLICT (event_key) WHERE event_key IS NOT NULL DO NOTHING;

    RETURN jsonb_build_object('success', true, 'status', 'rejected');

  ELSIF p_action = 'paid' THEN
    IF p_tx_hash IS NULL OR btrim(p_tx_hash) = '' THEN
      RETURN jsonb_build_object('error', 'Transaction hash required when marking as paid');
    END IF;

    UPDATE withdrawal_requests
    SET status = 'paid', admin_note = p_admin_note, tx_hash = p_tx_hash, processed_at = now()
    WHERE id = p_request_id;

    UPDATE transactions
    SET status = 'paid', tx_hash = p_tx_hash, admin_note = p_admin_note
    WHERE profile_id = v_request.profile_id
      AND type = 'withdraw'
      AND amount = -v_request.amount
      AND status = 'pending';

    INSERT INTO notifications (profile_id, title, message, type, event_key, withdrawal_request_id)
    VALUES (
      v_request.profile_id,
      '💸 Withdrawal Payment Successful',
      '🎉 Your withdrawal of ' || v_request.amount::text || ' MNX has been processed successfully.' || E'\n\n' ||
      '💰 Recipient Wallet: "' || v_request.wallet_address || '"' || E'\n\n' ||
      '🔗 Transaction Hash: "' || p_tx_hash || '"' || E'\n\n' ||
      '🙏 Thank you for being part of Mintrix.' || E'\n\n' ||
      '— Mintrix Team',
      'success',
      'withdrawal:' || p_request_id::text || ':paid',
      p_request_id
    )
    ON CONFLICT (event_key) WHERE event_key IS NOT NULL DO NOTHING;

    RETURN jsonb_build_object('success', true, 'status', 'paid');

  ELSE
    RETURN jsonb_build_object('error', 'Invalid action. Use approve, reject, or paid.');
  END IF;
END;
$function$;
