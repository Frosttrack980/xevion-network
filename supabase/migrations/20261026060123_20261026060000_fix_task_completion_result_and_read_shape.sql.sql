/*
# Fix task completion result handling and task completion reads

## Plain-English purpose
The task reward transaction is already created by the database, but the three-argument task completion wrapper was not returning that result to the app. This made the screen behave as if the claim had no usable response even though the server completed it.

## Database changes
- Replace the three-argument `complete_task` wrapper so it returns the JSON result from the four-argument implementation.
- No tables, columns, balances, or existing records are changed.

## Security
- Preserve the existing SECURITY DEFINER setting and public search path.
- Preserve the existing ownership and Telegram ID checks in the four-argument implementation.
- Preserve existing EXECUTE grants.

## Important notes
1. Existing task completions and their rewards remain unchanged.
2. New non-channel task claims now return `{ success, reward }` to the verified RPC proxy.
3. The frontend also accepts both current `out_*` RPC column names and legacy field names when reading completions.
*/

CREATE OR REPLACE FUNCTION public.complete_task(
  p_profile_id uuid,
  p_task_id uuid,
  p_tg_id bigint
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
BEGIN
  RETURN public.complete_task(p_profile_id, p_task_id, p_tg_id, NULL::uuid);
END;
$function$;

ALTER FUNCTION public.complete_task(uuid, uuid, bigint) SET search_path TO 'public';
