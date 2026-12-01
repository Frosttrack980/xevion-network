/*
# Fix mining plan purchase notification delivery channel

1. Purpose
- Fixes plan purchases made with the existing TON balance, which currently fail
  because the notification uses the unsupported `in_app` delivery channel.

2. Modified Function
- `public.purchase_plan`
- Changes only the mining-plan activation notification delivery channel from
  `in_app` to the existing supported `bot` value.
- The `bot` value is already treated by the notification center as visible in
  the app and does not trigger a Telegram message for this notification path.

3. Data and Behavior
- No tables, columns, rows, balances, plans, transactions, or existing
  notifications are deleted or modified.
- Plan activation, balance deduction, transaction creation, and notification
  wording remain unchanged.
- The corrected notification is inserted after successful plan activation and
  transaction creation, within the same database transaction.

4. Security
- No RLS policies, grants, function permissions, or authentication behavior
  are changed.
- The existing SECURITY DEFINER and `search_path=public` settings remain intact.

5. Important Notes
1. This fixes the generic `Request could not be completed` error shown when
   purchasing a mining plan with an existing TON balance.
2. New balance-based plan purchases will create the requested in-app notification.
3. Telegram notifications and on-chain payment verification behavior are unchanged.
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
    AND p.proname = 'purchase_plan';

  IF function_definition IS NULL THEN
    RAISE EXCEPTION 'purchase_plan function not found';
  END IF;

  updated_definition := regexp_replace(
    function_definition,
    '''success'',\s*''in_app'',',
    '''success'',
    ''bot'','
  );

  IF updated_definition = function_definition THEN
    RAISE EXCEPTION 'Expected in_app purchase notification channel was not found';
  END IF;

  EXECUTE updated_definition;
END $$;