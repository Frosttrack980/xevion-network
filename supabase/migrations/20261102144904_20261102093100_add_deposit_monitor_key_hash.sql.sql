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

-- Configure monitor_key_hash per environment using a newly generated secret SHA-256 hash;
-- never commit literal keys or hashes to migrations.