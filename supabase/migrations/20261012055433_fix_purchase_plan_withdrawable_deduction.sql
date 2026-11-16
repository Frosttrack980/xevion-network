/*
# Fix purchase_plan to deduct from withdrawable_balance

## Problem
When a user purchases a mining plan, the price is deducted from `balance` but
NOT from `withdrawable_balance`. This means if a user spends earnings on a plan
purchase, those earnings are still counted as "withdrawable." This causes
`withdrawable_balance > balance`, which is impossible — you can't withdraw
more than your total balance.

## Fix
- `purchase_plan`: Also deduct from `withdrawable_balance`, capped so it can't
  go below zero. The amount deducted from `withdrawable_balance` is
  `LEAST(v_plan.price, v_profile.withdrawable_balance)` — i.e. however much of
  the plan price was covered by earnings (vs. deposit money).
- Also fix existing data: recalculate `withdrawable_balance` for any profile
  where it exceeds `balance`, setting it to `LEAST(withdrawable_balance, balance)`.

## Functions Modified
- `purchase_plan`: Added withdrawable_balance deduction.
*/