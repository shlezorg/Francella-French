-- Explicit API-role privileges.
--
-- Newer Supabase projects no longer give anon/authenticated table privileges
-- by default, so without these every request fails with
-- "permission denied for table ..." before RLS is even consulted.
-- Row Level Security (see 20261215000100_core_schema.sql) still decides which
-- rows each role can see or change; these grants only open the door to it.

grant usage on schema public to anon, authenticated;

grant select on all tables in schema public to anon;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant usage, select on all sequences in schema public to anon, authenticated;

-- Students may only ever change their own display name, never their role.
revoke update on public.profiles from anon, authenticated;
grant update (full_name) on public.profiles to authenticated;

-- Same defaults for tables and sequences created later by the postgres role.
alter default privileges in schema public grant select on tables to anon;
alter default privileges in schema public grant select, insert, update, delete on tables to authenticated;
alter default privileges in schema public grant usage, select on sequences to anon, authenticated;
