/*
# Restrict the withdrawal RPC to the verified server

1. Purpose
- Prevents direct anonymous or authenticated calls to the privileged withdrawal function.
- Direct RPC access would bypass the Edge Function's Telegram init-data verification and allow forged profile parameters to reach the balance-changing function.

2. Modified Function Access
- `public.request_withdrawal(uuid, numeric, text, bigint)` remains available to `service_role`.
- Anonymous and authenticated roles can no longer execute it directly.
- The request-withdrawal Edge Function remains the public application entry point and verifies Telegram identity before calling it.

3. Data Safety
- No tables, columns, or existing rows are deleted or rewritten.
- Existing withdrawal validation and atomic balance deductions are unchanged.

4. Security
- Removes direct client access to this `SECURITY DEFINER` balance mutation.
- Keeps the function's fixed `public` search path and server-side profile ownership check.
*/

REVOKE EXECUTE ON FUNCTION public.request_withdrawal(uuid, numeric, text, bigint) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.request_withdrawal(uuid, numeric, text, bigint) TO service_role;
