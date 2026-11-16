-- Restrict profiles INSERT to only identity columns the client should set.
-- Balance, mining_power, verified_deposit, withdrawable_balance, etc. have
-- database defaults and must never be client-writable.
REVOKE INSERT ON profiles FROM anon, authenticated;
GRANT INSERT (tg_id, username, first_name, last_name, photo_url, referral_code) ON profiles TO anon, authenticated;

-- Also restrict deposit_verifications INSERT to only the fields the client should set.
-- The status and credited fields should be controlled by the verification process.
-- However, the client sets status='pending' and credited=false, which is fine —
-- the verify-deposit edge function and credit_verified_deposit function are the
-- only paths that change those to confirmed/true.
-- No change needed here since the client-set values are the correct initial values.
