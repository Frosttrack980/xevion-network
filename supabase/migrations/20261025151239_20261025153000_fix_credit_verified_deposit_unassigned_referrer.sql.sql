/*
# Fix verified deposit failure when no referral record is available

## Summary
Fixes a recurring failure in the verified TON deposit flow. Deposits were being
matched on-chain correctly, but `credit_verified_deposit` could fail at the end
of the transaction with `record "v_referrer" is not assigned yet`.

## Modified Function
- public.credit_verified_deposit
  - Adds a nullable `v_referrer_id` variable.
  - Stores the referrer ID only when a valid referrer profile is found.
  - Uses that nullable ID in the returned notification metadata instead of
    reading fields from an unassigned `RECORD` variable.
  - Deposit crediting, mining-plan activation, referral bonus calculations,
    notification inserts, and Telegram-related return values are otherwise
    unchanged.

## Data and Security
- No tables, columns, rows, balances, plans, or existing notifications are changed.
- No RLS policies, grants, function permissions, or authentication behavior are changed.
- The function remains SECURITY DEFINER with search_path = 'public'.

## Important Notes
1. Deposits without a referral now complete normally.
2. Deposits with an already-processed referral bonus now complete normally.
3. Valid referral bonuses continue to be credited exactly as before.
4. This change does not alter Telegram notification text or delivery rules.
*/

DO $$
DECLARE
  function_definition text;
  updated_definition text;
  old_declaration text;
  new_declaration text;
  old_return_expression text;
  new_return_expression text;
BEGIN
  SELECT pg_get_functiondef(p.oid)
  INTO function_definition
  FROM pg_proc p
  JOIN pg_namespace n ON n.oid = p.pronamespace
  WHERE n.nspname = 'public'
    AND p.proname = 'credit_verified_deposit';

  IF function_definition IS NULL THEN
    RAISE EXCEPTION 'credit_verified_deposit function not found';
  END IF;

  old_declaration := 'v_referrer RECORD;';
  new_declaration := 'v_referrer RECORD;
v_referrer_id uuid;';

  IF position(old_declaration IN function_definition) = 0 THEN
    RAISE EXCEPTION 'Expected v_referrer declaration was not found';
  END IF;

  updated_definition := replace(function_definition, old_declaration, new_declaration);

  old_return_expression := '''notification_profile_id'', CASE WHEN v_referrer.id IS NOT NULL THEN v_referrer.id ELSE NULL END,';
  new_return_expression := '''notification_profile_id'', v_referrer_id,';

  IF position(old_return_expression IN updated_definition) = 0 THEN
    RAISE EXCEPTION 'Expected unsafe referrer return expression was not found';
  END IF;

  updated_definition := replace(updated_definition, old_return_expression, new_return_expression);

  old_return_expression := 'v_referrer_tg_id := v_referrer.tg_id;';
  new_return_expression := 'v_referrer_id := v_referrer.id;
v_referrer_tg_id := v_referrer.tg_id;';

  IF position(old_return_expression IN updated_definition) = 0 THEN
    RAISE EXCEPTION 'Expected referrer assignment was not found';
  END IF;

  updated_definition := replace(updated_definition, old_return_expression, new_return_expression);
  EXECUTE updated_definition;
END $$;
