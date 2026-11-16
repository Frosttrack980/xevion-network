/*
# Add exact message hash and rate-limit columns to deposit_verifications

## Purpose
Enables cryptographically binding each deposit submission to the exact on-chain
transaction (via normalized external-in message hash, TEP-467) and server-side
rate limiting to prevent TONCenter API quota exhaustion from repeated requests.

## New Columns
- `deposit_verifications.ext_msg_hash` (text, nullable) — normalized external-in
  message hash computed from the TON Connect BOC using @ton/core. Unique per
  distinct external message, so it binds one submission to one on-chain tx.
- `deposit_verifications.last_checked_at` (timestamptz, nullable) — timestamp of
  the last on-chain API lookup for this deposit row. Used by the edge function
  to throttle repeated verification calls.

## Modified Tables
- `deposit_verifications` — two new nullable columns added. No existing data is
  changed or removed.

## Security
- A partial unique index on `ext_msg_hash` ensures the same external message
  cannot be credited to two different deposit rows. Only enforced where
  ext_msg_hash IS NOT NULL so existing rows are unaffected.
- No RLS policy changes. The table remains service-role only.
*/

ALTER TABLE public.deposit_verifications
  ADD COLUMN IF NOT EXISTS ext_msg_hash text,
  ADD COLUMN IF NOT EXISTS last_checked_at timestamptz;

CREATE UNIQUE INDEX IF NOT EXISTS idx_deposit_verifications_ext_msg_hash
  ON public.deposit_verifications (ext_msg_hash)
  WHERE ext_msg_hash IS NOT NULL;