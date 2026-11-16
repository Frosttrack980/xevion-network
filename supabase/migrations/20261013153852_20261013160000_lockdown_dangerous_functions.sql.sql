/*
# Lock down dangerous SECURITY DEFINER functions

## Issues
1. `process_withdrawal_admin` — callable by anon + authenticated via REST API.
   Admin-only function that approves/rejects/marks-paid withdrawals. Anyone could
   call it directly and manipulate withdrawal status.
2. `deduct_balance` — callable by anon + authenticated, no tg_id ownership check.
   Orphaned function (no callers in frontend or other DB functions). Anyone could
   deduct from any profile's balance by passing a profile_id.

## Fix
1. Revoke EXECUTE from anon and authenticated on `process_withdrawal_admin`.
   It's only called from the `process-withdrawal` edge function, which uses the
   service role key (bypasses EXECUTE grants). So anon/authenticated don't need it.
2. Drop `deduct_balance` entirely — it has no callers and duplicates logic already
   safely handled in `request_withdrawal` and `purchase_plan` (both verify tg_id).

## What is preserved
- All other SECURITY DEFINER functions retain their existing grants (they verify
  tg_id ownership internally, which is the correct pattern for this Telegram app).
- The edge function `process-withdrawal` continues to work because it uses the
  service role key, which is not subject to EXECUTE grants.
*/

REVOKE EXECUTE ON FUNCTION public.process_withdrawal_admin(uuid, text, text, text) FROM anon, authenticated;

DROP FUNCTION IF EXISTS public.deduct_balance(uuid, numeric);
