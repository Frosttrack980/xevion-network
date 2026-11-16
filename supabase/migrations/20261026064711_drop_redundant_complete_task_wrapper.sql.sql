-- The 3-argument complete_task wrapper collides with the 4-argument overload
-- (whose 4th param defaults to NULL). Postgres cannot resolve a 3-argument call
-- uniquely, so the RPC proxy fails with "function complete_task(uuid, uuid, bigint)
-- is not unique". Dropping the wrapper leaves only the 4-arg overload, which still
-- accepts 3-argument calls via its DEFAULT parameter.

DROP FUNCTION IF EXISTS public.complete_task(uuid, uuid, bigint);
