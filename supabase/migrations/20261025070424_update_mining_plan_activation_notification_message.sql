/*
# Update mining plan activation notification wording

## Summary
- Updates the in-app notification text shown after a mining plan purchase is verified and activated.
- New message format: `Your "{plan_name}" mining plan is active and mining has started.`

## Modified Functions
- `public.credit_verified_deposit` — changes only the in-app mining-plan activation message. The existing transaction ordering remains unchanged: blockchain verification is completed before this function runs, the plan/profile records are updated, and the notification is inserted afterward in the same database transaction.

## Security
- No tables, columns, RLS policies, grants, or function permissions are changed.
- The existing SECURITY DEFINER function and locked search path are preserved.

## Important Notes
1. Custom TON deposit notifications are unchanged.
2. Telegram notification wording and delivery are unchanged.
3. Existing notification rows are preserved; the new wording applies to future mining-plan activation notifications.
4. Notification insertion remains idempotent through the existing event key, so retries do not create duplicates.
*/

DO $$
DECLARE
  function_definition text;
  updated_definition text;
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

  updated_definition := replace(
    function_definition,
    'Your payment has been verified on the TON blockchain and the "',
    'Your "'
  );
  updated_definition := replace(
    updated_definition,
    '" mining plan is now active. Happy mining!',
    '" mining plan is active and mining has started.'
  );

  IF updated_definition = function_definition THEN
    RAISE EXCEPTION 'Expected mining plan notification text was not found';
  END IF;

  EXECUTE updated_definition;
END $$;