/*
# Reverse Erroneous Withdrawal and Fix Corrupted Balance

## Background
The demo user (tg_id 999999999) had a 526 MNX withdrawal approved because the
`purchase_plan` function incorrectly added plan prices to `withdrawable_balance`.
This made it look like the user had 526+ MNX in withdrawable earnings when they
actually only had ~22.59 MNX in real earnings. The withdrawal went through,
dropping `balance` to -508.41.

## What This Migration Does
1. Marks the erroneous 526 MNX withdrawal request as 'rejected' with an admin note.
2. Refunds the 526 MNX to the user's balance (reversing the deduction).
3. Recalculates the correct `withdrawable_balance` from scratch by summing all
   earning-type transactions (mining, daily, spin, task, referral) that are 'completed'.
4. Updates the withdrawal's transaction record to 'rejected' status.
5. Does NOT touch the `balance` column beyond the refund, because the balance arithmetic
   is self-consistent apart from the erroneous withdrawal deduction.
*/