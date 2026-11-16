/*
# Rebalance mining plans: price, hourly output, and daily ROI

## Problem
The existing plans had `mining_rate` (MNX per hour) values that were inconsistent
with the displayed `daily_roi` percentage. For example, Starter cost 5 TON with
1.5% daily ROI, which should earn 0.075 MNX/day (0.003125 MNX/hr), but the rate
was set to 0.05 MNX/hr = 1.2 MNX/day = 24% actual daily return — far higher than
the advertised 1.5%. This affected every paid tier.

## Solution
Recalculate `mining_rate` for every paid plan so it is exactly derived from:
  mining_rate = (price * daily_roi / 100) / 24

This makes the hourly output, daily earnings, and ROI percentage all
mathematically consistent. The ROI percentages are also adjusted to follow a
smoother, more logical progression from 2% (entry) to 6% (whale).

## New values

| Plan      | Price  | Daily ROI | Daily Earning | Hourly Rate   |
|-----------|--------|-----------|---------------|---------------|
| Free      | 0      | 0%        | —             | 0.01 (unchanged) |
| Starter   | 5      | 2.0%      | 0.10          | 0.004167      |
| Bronze    | 15     | 2.5%      | 0.375         | 0.015625      |
| Silver    | 30     | 3.0%      | 0.90          | 0.0375        |
| Gold      | 50     | 3.5%      | 1.75          | 0.072917      |
| Platinum  | 100    | 4.0%      | 4.00          | 0.166667      |
| Diamond   | 250    | 4.5%      | 11.25         | 0.46875       |
| Emerald   | 500    | 5.0%      | 25.00         | 1.041667      |
| Ruby      | 1000   | 5.5%      | 55.00         | 2.291667      |
| Whale     | 5000   | 6.0%      | 300.00        | 12.5          |

## Notes
1. Free Plan is unchanged (price=0, rate=0.01, ROI=0).
2. Prices stay the same — only `mining_rate` and `daily_roi` change.
3. Existing `user_plans` rows store a snapshot of `mining_rate` at purchase time,
   so users who already purchased a plan keep their original rate. Only new
   purchases use the updated values.
4. No schema changes, no RLS changes, no new tables.
*/

UPDATE investment_plans SET
  mining_rate = 0.004167,
  daily_roi = 2.0
WHERE name = 'Starter';

UPDATE investment_plans SET
  mining_rate = 0.015625,
  daily_roi = 2.5
WHERE name = 'Bronze';

UPDATE investment_plans SET
  mining_rate = 0.0375,
  daily_roi = 3.0
WHERE name = 'Silver';

UPDATE investment_plans SET
  mining_rate = 0.072917,
  daily_roi = 3.5
WHERE name = 'Gold';

UPDATE investment_plans SET
  mining_rate = 0.166667,
  daily_roi = 4.0
WHERE name = 'Platinum';

UPDATE investment_plans SET
  mining_rate = 0.46875,
  daily_roi = 4.5
WHERE name = 'Diamond';

UPDATE investment_plans SET
  mining_rate = 1.041667,
  daily_roi = 5.0
WHERE name = 'Emerald';

UPDATE investment_plans SET
  mining_rate = 2.291667,
  daily_roi = 5.5
WHERE name = 'Ruby';

UPDATE investment_plans SET
  mining_rate = 12.5,
  daily_roi = 6.0
WHERE name = 'Whale';
