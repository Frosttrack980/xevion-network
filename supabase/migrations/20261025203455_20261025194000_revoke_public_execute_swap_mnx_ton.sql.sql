/*
# Revoke PUBLIC EXECUTE on swap_mnx_ton overloads

## Plain-English explanation

Postgres grants EXECUTE on every new function to PUBLIC by default. The previous
migration revoked the explicit `anon` and `authenticated` grants, but the implicit
PUBLIC grant (`=X/postgres` in the ACL) remained, so `has_function_privilege('anon',
..., 'EXECUTE')` still returned true because anon inherits PUBLIC.

This migration revokes EXECUTE on both `swap_mnx_ton` overloads from PUBLIC,
closing the direct-call bypass completely. The `service_role` and `postgres` have
their own explicit EXECUTE grants, so edge functions using the service role key
continue to work.

## Functions affected

- `public.swap_mnx_ton(uuid, bigint, text, numeric, numeric)` — the live-price overload.
- `public.swap_mnx_ton(uuid, bigint, text, numeric)` — the stub overload.

## Security changes

- REVOKE EXECUTE on both `swap_mnx_ton` overloads FROM PUBLIC.

## Important notes

1. The service role retains its explicit EXECUTE grant and is unaffected.
2. No data is modified or deleted.
3. Idempotent: re-running on an already-revoked grant is a no-op.
*/

REVOKE EXECUTE ON FUNCTION public.swap_mnx_ton(uuid, bigint, text, numeric, numeric) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.swap_mnx_ton(uuid, bigint, text, numeric) FROM PUBLIC;