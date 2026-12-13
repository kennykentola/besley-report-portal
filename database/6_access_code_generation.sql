-- Run AFTER 5_admin_user_management.sql. Safe to run more than once.
-- Access codes are normally created automatically when a student is added
-- (see 2_schema_update.sql). These functions let an admin create codes for any
-- students who somehow don't have one yet, and replace a lost/old code.
-- A regenerated code replaces the old one immediately: the old code stops working.

create or replace function admin_generate_codes(p_class text) returns int
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if my_role() <> 'admin' then raise exception 'admin only'; end if;
  insert into student_codes(student_id, code)
  select s.id, upper(substr(md5(gen_random_uuid()::text), 1, 10))
  from students s where s.class = trim(p_class)
  on conflict (student_id) do nothing;
  get diagnostics n = row_count;
  return n;
end $$;

create or replace function admin_regenerate_code(p_student uuid) returns text
language plpgsql security definer set search_path = public as $$
declare c text := upper(substr(md5(gen_random_uuid()::text), 1, 10));
begin
  if my_role() <> 'admin' then raise exception 'admin only'; end if;
  insert into student_codes(student_id, code) values (p_student, c)
  on conflict (student_id) do update set code = excluded.code;
  return c;
end $$;

notify pgrst, 'reload schema';
