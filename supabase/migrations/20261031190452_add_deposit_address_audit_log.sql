/*
# Add deposit address audit log

1. New Tables
- `deposit_address_audit_log`
  - `id` (bigserial, primary key)
  - `old_address` (text, nullable — null for the first-ever entry)
  - `new_address` (text, not null)
  - `updated_by` (text, nullable — label of who made the change)
  - `changed_at` (timestamptz, default now())

2. Security
- Enable RLS on `deposit_address_audit_log`.
- No direct table access for anon or authenticated (admin-only data).
- Grant SELECT/INSERT to `service_role` only (edge functions use the service role key).
- Grant USAGE on the sequence to `service_role` for inserts.

3. Purpose
- Tracks every change to the TON deposit receiving address stored in `deposit_settings`.
- Each row records the previous address, the new address, who changed it, and when.
- Read by the admin dashboard to display a full history of address changes.
- Written to by the `admin-deposit-action` edge function every time `update-settings` runs.
*/

CREATE TABLE IF NOT EXISTS deposit_address_audit_log (
  id bigserial PRIMARY KEY,
  old_address text,
  new_address text NOT NULL,
  updated_by text,
  changed_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE deposit_address_audit_log ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT ON deposit_address_audit_log TO service_role;
GRANT USAGE ON SEQUENCE deposit_address_audit_log_id_seq TO service_role;
