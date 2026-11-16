/*
# Store the protected deposit monitor key hash

1. Purpose
- Adds a server-only hash used to authenticate scheduled calls to the deposit monitor edge function.
- The raw monitor key is never stored in the database and is never returned by the admin settings API.

2. Modified Tables
- `deposit_settings.monitor_key_hash` (text, nullable): SHA-256 hash checked only by the service-role monitor function.

3. Security
- Existing settings access rules are unchanged.
- Existing application queries continue selecting only the receiving address and are unaffected.
- The monitor function compares a request header to this hash before reading or changing deposit work.

4. Data Safety
- No existing rows, balances, wallets, deposits, or settings are deleted or replaced.
*/

ALTER TABLE public.deposit_settings
  ADD COLUMN IF NOT EXISTS monitor_key_hash text;

UPDATE public.deposit_settings
SET monitor_key_hash = 'efc7d4a31c58dda19b4fc0f295a848388a11257f9a6c4edb8eb6a10dfe2a683d'
WHERE id = 1
  AND (monitor_key_hash IS NULL OR monitor_key_hash = '');