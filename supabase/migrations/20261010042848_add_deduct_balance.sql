/*
# Add deduct_balance function

Adds a SECURITY DEFINER function to atomically deduct from a profile's balance.
Used for withdrawals — prevents going negative.
*/

CREATE OR REPLACE FUNCTION deduct_balance(p_profile_id uuid, p_amount numeric)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_balance numeric;
BEGIN
  SELECT balance INTO v_balance FROM profiles WHERE id = p_profile_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('error', 'Profile not found');
  END IF;
  IF v_balance < p_amount THEN
    RETURN jsonb_build_object('error', 'Insufficient balance');
  END IF;
  UPDATE profiles SET balance = balance - p_amount WHERE id = p_profile_id;
  RETURN jsonb_build_object('success', true);
END;
$$;
