/*
# Lock down special spin administration tables

## Plain-English purpose
The special spin access tables are administrative data. They were accidentally granted full table access to anonymous and signed-in app users, even though the app only needs administrators and server functions to use them.

## Security changes
- Revoke all table privileges on `special_spin_access` from `anon` and `authenticated`.
- Revoke all table privileges on `special_spin_access_audit` from `anon` and `authenticated`.
- Keep full access for `service_role`, which is used by the protected admin edge functions and privileged database functions.
- Keep row-level security enabled and deny direct Data API access by default.

## Data safety
- No rows are deleted or changed.
- No columns, tables, or functions are removed.
- The admin panel continues using the protected admin edge functions.
*/

REVOKE ALL PRIVILEGES ON TABLE public.special_spin_access FROM anon, authenticated;
REVOKE ALL PRIVILEGES ON TABLE public.special_spin_access_audit FROM anon, authenticated;
GRANT ALL PRIVILEGES ON TABLE public.special_spin_access TO service_role;
GRANT ALL PRIVILEGES ON TABLE public.special_spin_access_audit TO service_role;
