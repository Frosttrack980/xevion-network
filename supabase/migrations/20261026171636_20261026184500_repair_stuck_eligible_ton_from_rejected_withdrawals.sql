/*
# Repair stuck eligible_ton balances from rejected withdrawals

1. Purpose
- A previous version of `process_withdrawal_admin` refunded `ton_balance` on rejection
  but not `eligible_ton`. This left affected users with an artificially low eligible
  balance, permanently blocking withdrawals even though their total balance was healthy.
- The function has now been fixed (see prior migration). This one-time repair restores
  the affected profiles so their eligible balance reflects the rejected refunds they
  should have received.

2. Repair Logic
- For each profile that has rejected withdrawal requests, compute the total rejected
  amount and add it back to `eligible_ton`.
- Cap the result at `ton_balance` to honor the `eligible_ton <= ton_balance` invariant.
- Only profiles where the corrected value differs from the current value are updated.
- This is a one-time data repair, not a recurring trigger.

3. Data Safety
- No tables or columns are dropped, renamed, or re-typed.
- `eligible_ton` is only ever increased (never decreased) and is capped at
  `ton_balance`, so both invariants (`eligible_ton <= ton_balance`,
  `eligible_ton >= 0`) are preserved.
- No other profile fields are touched.

4. Security
- This migration runs with service-role privileges (DDL/data repair only).
- No new grants, policies, or function exposure changes are made.
*/

UPDATE profiles p
SET eligible_ton = LEAST(p.eligible_ton + COALESCE(rj.rejected_total, 0), p.ton_balance)
FROM (
  SELECT wr.profile_id, SUM(wr.amount) AS rejected_total
  FROM withdrawal_requests wr
  WHERE wr.status = 'rejected'
  GROUP BY wr.profile_id
) rj
WHERE p.id = rj.profile_id
  AND LEAST(p.eligible_ton + rj.rejected_total, p.ton_balance) != p.eligible_ton;
