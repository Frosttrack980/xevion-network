/*
# Allow swap transaction records

## Summary
Adds `swap` to the allowed transaction types so completed MNX ↔ TON swaps can be recorded in the existing transaction ledger.

## Modified Tables
- `transactions`: updates the existing `transactions_type_check` constraint to allow the `swap` value.

## Security
- No access permissions or row policies are changed.
- Existing transaction ownership and write paths remain unchanged.

## Important Notes
1. This is a non-destructive constraint update.
2. Existing transaction records are preserved.
3. The swap function can now complete its ledger insert atomically instead of failing after changing balances.
*/

ALTER TABLE transactions DROP CONSTRAINT IF EXISTS transactions_type_check;

ALTER TABLE transactions ADD CONSTRAINT transactions_type_check
  CHECK (type IN ('deposit','withdraw','mining','referral','daily','spin','task','verification','swap'));
