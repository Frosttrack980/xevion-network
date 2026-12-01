/*
# Add deposit_settings table for centralized wallet deposit address configuration

1. New Tables
- `deposit_settings` — singleton configuration table (single row, id=1) that stores
  the TON receiving wallet address for user deposits.
  - `id` (int, primary key, always 1)
  - `ton_receiving_address` (text, not null) — the wallet address where users send TON deposits
  - `updated_at` (timestamptz, default now()) — last modification timestamp
  - `updated_by` (text, nullable) — label of who made the last change (admin note)
2. Data
- Seeds the singleton row with placeholder `REPLACE_WITH_AUREVIX_TON_ADDRESS`
  until the AUREVIX receiving wallet is configured via Admin Settings or
  migration update.
3. Security
- Enable RLS on `deposit_settings`.
- Grant column-level SELECT (excluding server-only secrets/hashes) to `anon, authenticated` so the frontend can read the deposit address.
- Grant SELECT, UPDATE to `service_role` so the admin edge function can read/update.
- No INSERT/UPDATE/DELETE policies for anon/authenticated — only service_role can modify.
- SELECT policy for anon+authenticated uses `USING (true)` because the deposit address
  is intentionally public (all users need it to send deposits).
4. Important Notes
- The verify-deposit edge function will read from this table instead of a hardcoded constant.
- The DepositScreen frontend will fetch the address from this table instead of a hardcoded constant.
- Existing deposit_verifications records are untouched.
- The credit_verified_deposit DB function is unchanged.
*/

CREATE TABLE IF NOT EXISTS deposit_settings (
  id integer PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  ton_receiving_address text NOT NULL,
  updated_at timestamptz DEFAULT now(),
  updated_by text
);

ALTER TABLE deposit_settings ENABLE ROW LEVEL SECURITY;

-- Seed with a safe placeholder until AUREVIX wallet address is configured
INSERT INTO deposit_settings (id, ton_receiving_address, updated_by)
VALUES (1, 'REPLACE_WITH_AUREVIX_TON_ADDRESS', 'migration')
ON CONFLICT (id) DO NOTHING;

-- Frontend can read only non-secret public fields
GRANT SELECT (id, ton_receiving_address, updated_at, updated_by) ON deposit_settings TO anon, authenticated;

-- Service role can read and update (admin edge function uses service_role key)
GRANT SELECT, UPDATE ON deposit_settings TO service_role;

-- Public read policy (deposit address is intentionally public)
DROP POLICY IF EXISTS "public_read_deposit_settings" ON deposit_settings;
CREATE POLICY "public_read_deposit_settings"
ON deposit_settings FOR SELECT
TO anon, authenticated USING (true);

-- No write policies for anon/authenticated — only service_role can modify (bypasses RLS)
