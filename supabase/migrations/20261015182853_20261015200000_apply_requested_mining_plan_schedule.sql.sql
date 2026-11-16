/*
# Apply requested mining plan schedule

## Purpose
Update the mining plan catalog to match the requested plan table. The table's
Daily Output values are converted into the hourly `mining_rate` used by the app
by dividing each daily amount by 24.

## Updated plans
- Free: 0 TON, 5% daily rate, 0.0500 MNX/day, 0.002083333 MNX/hour.
- Starter: 5 TON, 6% daily rate, 0.3000 MNX/day, 0.0125 MNX/hour.
- Bronze: 15 TON, 6.5% daily rate, 0.9750 MNX/day, 0.040625 MNX/hour.
- Silver: 30 TON, 7% daily rate, 2.1000 MNX/day, 0.0875 MNX/hour.
- Gold: 50 TON, 7.5% daily rate, 3.7500 MNX/day, 0.15625 MNX/hour.
- Platinum: 100 TON, 8% daily rate, 8.0000 MNX/day, 0.333333333 MNX/hour.
- Diamond: 250 TON, 8.5% daily rate, 21.2500 MNX/day, 0.885416667 MNX/hour.
- Emerald: 500 TON, 9% daily rate, 45.0000 MNX/day, 1.875 MNX/hour.
- Ruby: 1,000 TON, 9.5% daily rate, 95.0000 MNX/day, 3.958333333 MNX/hour.
- Whale: 2,500 TON, 10% daily rate, 250.0000 MNX/day, 10.416666667 MNX/hour.

## Data safety
- Only existing `investment_plans` catalog rows are updated.
- Existing `user_plans` snapshots are not changed, so current users retain the
  rate saved when they purchased or activated their plan.
- No tables, columns, policies, permissions, or user balances are changed.
*/

UPDATE investment_plans SET price = 0, mining_rate = 0.002083333, daily_roi = 5.0 WHERE name = 'Free Plan';
UPDATE investment_plans SET price = 5, mining_rate = 0.0125, daily_roi = 6.0 WHERE name = 'Starter';
UPDATE investment_plans SET price = 15, mining_rate = 0.040625, daily_roi = 6.5 WHERE name = 'Bronze';
UPDATE investment_plans SET price = 30, mining_rate = 0.0875, daily_roi = 7.0 WHERE name = 'Silver';
UPDATE investment_plans SET price = 50, mining_rate = 0.15625, daily_roi = 7.5 WHERE name = 'Gold';
UPDATE investment_plans SET price = 100, mining_rate = 0.333333333, daily_roi = 8.0 WHERE name = 'Platinum';
UPDATE investment_plans SET price = 250, mining_rate = 0.885416667, daily_roi = 8.5 WHERE name = 'Diamond';
UPDATE investment_plans SET price = 500, mining_rate = 1.875, daily_roi = 9.0 WHERE name = 'Emerald';
UPDATE investment_plans SET price = 1000, mining_rate = 3.958333333, daily_roi = 9.5 WHERE name = 'Ruby';
UPDATE investment_plans SET price = 2500, mining_rate = 10.416666667, daily_roi = 10.0 WHERE name = 'Whale';
