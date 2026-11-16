/*
# Improve deposit verification tracking

1. Purpose
- Preserve the sender wallet used for each deposit submission so later retries use the same verified wallet.
- Store a human-readable verification failure reason for support and user-facing diagnostics.

2. Modified Table
- `deposit_verifications.sender_address` (text, nullable) — wallet that sent the deposit.
- `deposit_verifications.failure_reason` (text, nullable) — reason recorded when verification or crediting fails.

3. Data Safety
- Existing deposit records are preserved.
- Both new columns are nullable so existing rows remain valid.

4. Security
- No access policies are changed.
- The verification edge function remains responsible for validating Telegram ownership and blockchain matching.
*/

ALTER TABLE public.deposit_verifications
  ADD COLUMN IF NOT EXISTS sender_address text;

ALTER TABLE public.deposit_verifications
  ADD COLUMN IF NOT EXISTS failure_reason text;