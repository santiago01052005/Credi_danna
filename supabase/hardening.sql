-- Endurecimiento para Supabase.
-- Ejecutar UNA VEZ después de crear las tablas con:
--   python -m app.cli init-db --owner-username ... --owner-password ...
--
-- La API se conecta con el usuario de PostgreSQL (postgres) por DATABASE_URL,
-- por lo que RLS no le aplica. El rol anon/authenticated de Supabase queda sin
-- acceso directo a las tablas: toda lectura y escritura pasa por FastAPI.

do $$
declare
  tbl record;
begin
  for tbl in
    select tablename
    from pg_tables
    where schemaname = 'public'
  loop
    execute format('alter table public.%I enable row level security', tbl.tablename);
    execute format('revoke all on table public.%I from anon, authenticated', tbl.tablename);
  end loop;
end $$;

revoke all on all sequences in schema public from anon, authenticated;
alter default privileges in schema public revoke all on tables from anon, authenticated;
alter default privileges in schema public revoke all on sequences from anon, authenticated;
