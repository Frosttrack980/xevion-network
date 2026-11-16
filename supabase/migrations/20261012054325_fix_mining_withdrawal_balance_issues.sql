/*
# Fix Mining Accrual, Plan Purchase, and Withdrawal Balance Issues

## Problems Fixed

1. **purchase_plan incorrectly added plan price to withdrawable_balance**
   - When a user purchased a mining plan, the plan price was added to `withdrawable_balance`,
     treating investment money as withdrawable earnings. This allowed users to withdraw
     their deposit/plan money, which should only be withdrawable as earnings (mining, tasks, etc).
   - Fix: Removed `withdrawable_balance = withdrawable_balance + v_plan.price` from purchase_plan.

2. **request_withdrawal did not check total balance**
   - The function only checked `withdrawable_balance >= amount` but not `balance >= amount`.
   - If withdrawable_balance was inflated (bug #1), balance could go negative.
   - Fix: Added a `balance >= p_amount` guard.

3. **claim_mining capped at 24 hours**
   - If a user was away for more than 24 hours, they only earned 24 hours of mining.
   - Fix: Increased cap to 168 hours (7 days) so mining accrues for a full week of absence.

4. **Corrupted user balance data**
   - The demo user (tg_id 999999999) had a negative balance (-508.41) because a 526 MNX
     withdrawal was allowed based on the inflated withdrawable_balance from bug #1.
   - Fix: Reversed the erroneous withdrawal, recalculated correct balance and
     withdrawable_balance, and marked the withdrawal request as rejected.

## Functions Modified
- `purchase_plan`: Removed withdrawable_balance increase on plan purchase.
- `request_withdrawal`: Added balance >= amount guard.
- `claim_mining`: Increased mining accrual cap from 24h to 168h.

## Data Fixes
- Reversed the erroneous 526 MNX withdrawal for the demo user.
- Recalculated correct balance (17.59) and withdrawable_balance (22.59).
- Marked the pending withdrawal request as rejected with admin note.
*/