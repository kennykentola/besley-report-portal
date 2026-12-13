-- Run AFTER 1_schema.sql. Safe to run more than once.
create table if not exists student_codes (
  student_id uuid primary key references students(id) on delete cascade,
  code text not null
);
alter table student_codes enable row level security;
drop policy if exists "admin only codes" on student_codes;
create policy "admin only codes" on student_codes for all using (my_role() = 'admin') with check (my_role() = 'admin');

create or replace function make_code() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into student_codes(student_id, code) values (new.id, upper(substr(md5(gen_random_uuid()::text), 1, 10))) on conflict do nothing;
  return new;
end $$;
drop trigger if exists students_code on students;
create trigger students_code after insert on students for each row execute function make_code();
insert into student_codes(student_id, code)
  select id, upper(substr(md5(gen_random_uuid()::text), 1, 10)) from students on conflict do nothing;

create table if not exists claim_attempts (user_id uuid, at timestamptz default now());
alter table claim_attempts enable row level security;

create or replace function claim_child(p_adm text, p_code text) returns text
language plpgsql security definer set search_path = public as $$
declare sid uuid; tries int;
begin
  if auth.uid() is null then return 'Please sign in first.'; end if;
  select count(*) into tries from claim_attempts where user_id = auth.uid() and at > now() - interval '1 hour';
  if tries >= 10 then return 'Too many wrong attempts. Try again in an hour or ask the school office.'; end if;
  select s.id into sid from students s join student_codes c on c.student_id = s.id
    where s.admission_no = trim(p_adm) and c.code = upper(trim(p_code));
  if sid is null then
    insert into claim_attempts(user_id) values (auth.uid());
    return 'Admission number or access code is not correct.';
  end if;
  insert into profiles(id, role) values (auth.uid(), 'parent') on conflict (id) do nothing;
  insert into parent_students values (auth.uid(), sid) on conflict do nothing;
  return 'ok';
end $$;

create or replace function set_role(p_email text, p_role text) returns void
language plpgsql security definer set search_path = public as $$
declare uid uuid;
begin
  if my_role() <> 'admin' then raise exception 'admin only'; end if;
  if p_role not in ('teacher','admin','parent') then raise exception 'bad role'; end if;
  select id into uid from auth.users where lower(email) = lower(trim(p_email));
  if uid is null then raise exception 'No account with that email. They must create an account first.'; end if;
  insert into profiles(id, role) values (uid, p_role) on conflict (id) do update set role = excluded.role;
end $$;

notify pgrst, 'reload schema';
