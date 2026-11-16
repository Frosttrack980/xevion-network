/*
# Add invariant guards for eligible balances

## Purpose
Guarantee at the database level that eligible subtotals never exceed the real
balances they are drawn from. This protects against seeding drift and any future
function that forgets to keep the eligible columns in sync.

## Changes
- Add CHECK constraints on `profiles`:
  - `eligible_mnx <= balance`
  - `eligible_ton <= ton_balance`
  - both eligible columns >= 0
- The constraints are added with NOT VALID first (so existing rows are not
  re-checked during the lock) then VALIDATED, which is the safe pattern for
  large tables. Current rows already satisfy the invariants (clamped in the
  previous migration).

## Data safety
- No columns, balances, or rows are changed. The constraints only enforce what
  is already true.
*/

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'eligible_mnx_le_balance' AND conrelid = 'profiles'::regclass
  ) THEN
    ALTER TABLE profiles ADD CONSTRAINT eligible_mnx_le_balance CHECK (eligible_mnx <= balance) NOT VALID;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'eligible_ton_le_ton_balance' AND conrelid = 'profiles'::regclass
  ) THEN
    ALTER TABLE profiles ADD CONSTRAINT eligible_ton_le_ton_balance CHECK (eligible_ton <= ton_balance) NOT VALID;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'eligible_mnx_nonneg' AND conrelid = 'profiles'::regclass
  ) THEN
    ALTER TABLE profiles ADD CONSTRAINT eligible_mnx_nonneg CHECK (eligible_mnx >= 0) NOT VALID;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'eligible_ton_nonneg' AND conrelid = 'profiles'::regclass
  ) THEN
    ALTER TABLE profiles ADD CONSTRAINT eligible_ton_nonneg CHECK (eligible_ton >= 0) NOT VALID;
  END IF;
END $$;

ALTER TABLE profiles VALIDATE CONSTRAINT eligible_mnx_le_balance;
ALTER TABLE profiles VALIDATE CONSTRAINT eligible_ton_le_ton_balance;
ALTER TABLE profiles VALIDATE CONSTRAINT eligible_mnx_nonneg;
ALTER TABLE profiles VALIDATE CONSTRAINT eligible_ton_nonneg;
