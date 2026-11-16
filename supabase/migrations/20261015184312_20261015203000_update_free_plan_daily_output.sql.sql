/*
# Update Free plan daily output

## Purpose
Increase the Free plan's daily mining output from 0.0500 MNX to exactly
0.1000 MNX per day.

## Changes
- Update the existing `investment_plans` row named `Free Plan`.
- Set its hourly mining rate to 0.004166667 MNX/hour, which produces 0.1000
  MNX over 24 hours.
- Keep the Free plan price at 0 TON and its daily rate at 5%.

## Security and data safety
- No tables, columns, policies, permissions, balances, or user plan history
  are changed.
- Existing user plan snapshots are not changed; this updates the current Free
  plan catalog value for future and currently profile-linked Free plan usage.
*/

UPDATE investment_plans
SET mining_rate = 0.004166667,
    price = 0,
    daily_roi = 5.0
WHERE name = 'Free Plan';
