/*
# Add Show Next Plan Upgrade Requirement Setting to withdrawal_settings

1. Purpose
- Adds `show_next_plan_upgrade_requirement` (`boolean NOT NULL DEFAULT false`) to `public.withdrawal_settings`.
- Default is `false` (OFF).
- Controls only user-facing visibility of a dynamic next-plan upgrade prompt when a user initiates a withdrawal.
- Does NOT modify `request_withdrawal`, existing Free Withdrawal rules, per-user overrides, deposit requirements, plan logic, or user balances.

2. Security & Preservation
- Preserves existing `withdrawal_settings` row (`id = 1`), `free_withdrawal_enabled`, and `minimum_withdrawal_ton`.
- Preserves existing RLS policies and least-privilege grants.
*/

ALTER TABLE public.withdrawal_settings
  ADD COLUMN IF NOT EXISTS show_next_plan_upgrade_requirement boolean NOT NULL DEFAULT false;

UPDATE public.withdrawal_settings
SET show_next_plan_upgrade_requirement = false
WHERE id = 1 AND show_next_plan_upgrade_requirement IS NULL;
