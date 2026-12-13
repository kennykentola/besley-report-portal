-- Run AFTER 4_signatures_and_ownership.sql. Safe to run more than once.
-- Lets an admin SEE every account (including accounts with no role yet) and manage them:
-- change roles, edit display names, remove a profile, and unlink parents from children.
-- Note: removing a profile does not delete the login account itself (that still happens
-- in Supabase > Authentication if ever needed); the person simply has no role until one
-- is given again. An admin cannot change/remove their own account, nor remove the last admin.

create or replace function admin_user_list() returns table (
  id uuid, email text, full_name text, role text,
  created_at timestamptz, last_sign_in_at timestamptz,
  child_count int, children text)
language plpgsql security definer stable set search_path = public as $$
begin
  if my_role() <> 'admin' then raise exception 'admin only'; end if;
  return query
  select u.id, u.email, p.full_name, p.role, u.created_at, u.last_sign_in_at,
    coalesce(c.n, 0), c.list
  from auth.users u
  left join profiles p on p.id = u.id
  left join lateral (
    select count(*)::int n, string_agg(s.name || ' (' || s.admission_no || ')', ', ' order by s.name) list
    from parent_students ps join students s on s.id = ps.student_id
    where ps.parent_id = u.id
  ) c on true
  order by u.created_at;
end $$;

create or replace function admin_set_role_by_id(p_id uuid, p_role text) returns void
language plpgsql security definer set search_path = public as $$
declare old_role text; admins int;
begin
  if my_role() <> 'admin' then raise exception 'admin only'; end if;
  if p_id = auth.uid() then raise exception 'You cannot change your own role. Ask another admin.'; end if;
  if p_role not in ('teacher','admin','parent','principal') then raise exception 'bad role'; end if;
  select role into old_role from profiles where id = p_id;
  if old_role = 'admin' and p_role <> 'admin' then
    select count(*) into admins from profiles where role = 'admin';
    if admins <= 1 then raise exception 'This is the only admin account. Give another person the admin role first.'; end if;
  end if;
  insert into profiles(id, role) values (p_id, p_role)
  on conflict (id) do update set role = excluded.role;
end $$;

create or replace function admin_remove_user_profile(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare old_role text; admins int;
begin
  if my_role() <> 'admin' then raise exception 'admin only'; end if;
  if p_id = auth.uid() then raise exception 'You cannot remove your own account. Ask another admin.'; end if;
  select role into old_role from profiles where id = p_id;
  if old_role = 'admin' then
    select count(*) into admins from profiles where role = 'admin';
    if admins <= 1 then raise exception 'This is the only admin account. Give another person the admin role first.'; end if;
  end if;
  delete from profiles where id = p_id;
end $$;

create or replace function admin_set_user_name(p_id uuid, p_name text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if my_role() <> 'admin' then raise exception 'admin only'; end if;
  update profiles set full_name = nullif(trim(coalesce(p_name,'')), '') where id = p_id;
end $$;

create or replace function admin_parent_links(p_parent uuid) returns table (
  student_id uuid, admission_no text, name text, class text)
language plpgsql security definer stable set search_path = public as $$
begin
  if my_role() <> 'admin' then raise exception 'admin only'; end if;
  return query
  select s.id, s.admission_no, s.name, s.class
  from parent_students ps join students s on s.id = ps.student_id
  where ps.parent_id = p_parent
  order by s.name;
end $$;

create or replace function admin_unlink_parent(p_parent uuid, p_student uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if my_role() <> 'admin' then raise exception 'admin only'; end if;
  delete from parent_students where parent_id = p_parent and student_id = p_student;
end $$;

notify pgrst, 'reload schema';
