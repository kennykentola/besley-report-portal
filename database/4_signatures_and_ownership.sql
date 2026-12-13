-- Run AFTER 1_schema.sql, 2_schema_update.sql and 3_existing_install_scoring_migration.sql.
-- Safe to run more than once. Run this in Supabase > SQL Editor.
-- Adds: teacher/principal signatures on reports, a principal role, and
-- ownership so a record can be edited only by the teacher who uploaded it or by an admin.
-- Records created before this migration have no owner yet: the first teacher to
-- save/edit one becomes its owner (admins can always edit).

-- new role: principal (can read reports, set the principal's comment and sign the principal line)
do $$
declare c record;
begin
  for c in select conname from pg_constraint where conrelid = 'public.profiles'::regclass and contype = 'c' loop
    execute format('alter table public.profiles drop constraint %I', c.conname);
  end loop;
end $$;
alter table profiles add constraint profiles_role_check check (role in ('admin','teacher','parent','principal'));

-- saved signature + display name on the profile
alter table profiles add column if not exists signature text;

-- who created/uploaded each record
alter table students add column if not exists created_by uuid references profiles(id) on delete set null;
alter table students add column if not exists updated_by uuid references profiles(id) on delete set null;
alter table students add column if not exists updated_at timestamptz not null default now();
alter table results add column if not exists uploaded_by uuid references profiles(id) on delete set null;
alter table results add column if not exists updated_by uuid references profiles(id) on delete set null;
alter table results add column if not exists updated_at timestamptz not null default now();
alter table report_meta add column if not exists uploaded_by uuid references profiles(id) on delete set null;
alter table report_meta add column if not exists updated_by uuid references profiles(id) on delete set null;
alter table report_meta add column if not exists updated_at timestamptz not null default now();

-- signatures on the report itself (image data, who signed, when, and their name at signing time)
alter table report_meta add column if not exists teacher_signature text;
alter table report_meta add column if not exists teacher_signed_by uuid references profiles(id) on delete set null;
alter table report_meta add column if not exists teacher_signed_at timestamptz;
alter table report_meta add column if not exists teacher_signed_name text;
alter table report_meta add column if not exists principal_signature text;
alter table report_meta add column if not exists principal_signed_by uuid references profiles(id) on delete set null;
alter table report_meta add column if not exists principal_signed_at timestamptz;
alter table report_meta add column if not exists principal_signed_name text;

-- stamp the creator on new rows (teachers/admins only, so a principal signing a
-- fresh report does not become the owner of that report)
create or replace function claim_student_owner() returns trigger
language plpgsql set search_path = public as $$
begin
  if auth.uid() is not null and my_role() in ('admin','teacher') and new.created_by is null then
    new.created_by := auth.uid();
  end if;
  return new;
end $$;
create or replace function claim_row_owner() returns trigger
language plpgsql set search_path = public as $$
begin
  if auth.uid() is not null and my_role() in ('admin','teacher') and new.uploaded_by is null then
    new.uploaded_by := auth.uid();
  end if;
  return new;
end $$;
drop trigger if exists students_owner on students;
create trigger students_owner before insert on students for each row execute function claim_student_owner();
drop trigger if exists results_owner on results;
create trigger results_owner before insert on results for each row execute function claim_row_owner();
drop trigger if exists report_meta_owner on report_meta;
create trigger report_meta_owner before insert on report_meta for each row execute function claim_row_owner();

-- editing rules: staff can read everything; a teacher can change only records they
-- uploaded (or records with no owner yet); admins can change everything.
-- principals cannot edit scores or student details directly (they sign/comment via the functions below).
drop policy if exists "staff students" on students;
drop policy if exists "staff read students" on students;
create policy "staff read students" on students for select using (my_role() in ('admin','teacher','principal'));
create policy "staff insert students" on students for insert with check (
  my_role() in ('admin','teacher') and (created_by is null or created_by = auth.uid() or my_role() = 'admin'));
create policy "staff update students" on students for update
  using (my_role() = 'admin' or created_by = auth.uid() or created_by is null)
  with check (my_role() = 'admin' or created_by = auth.uid() or created_by is null);
create policy "staff delete students" on students for delete
  using (my_role() = 'admin' or created_by = auth.uid());

drop policy if exists "staff results" on results;
drop policy if exists "staff read results" on results;
create policy "staff read results" on results for select using (my_role() in ('admin','teacher','principal'));
create policy "staff insert results" on results for insert with check (
  my_role() in ('admin','teacher') and (uploaded_by is null or uploaded_by = auth.uid() or my_role() = 'admin'));
create policy "staff update results" on results for update
  using (my_role() = 'admin' or uploaded_by = auth.uid() or uploaded_by is null)
  with check (my_role() = 'admin' or uploaded_by = auth.uid() or uploaded_by is null);
create policy "staff delete results" on results for delete
  using (my_role() = 'admin' or uploaded_by = auth.uid());

drop policy if exists "staff meta" on report_meta;
drop policy if exists "staff read meta" on report_meta;
create policy "staff read meta" on report_meta for select using (my_role() in ('admin','teacher','principal'));
create policy "staff insert meta" on report_meta for insert with check (
  my_role() in ('admin','teacher') and (uploaded_by is null or uploaded_by = auth.uid() or my_role() = 'admin'));
create policy "staff update meta" on report_meta for update
  using (my_role() = 'admin' or uploaded_by = auth.uid() or uploaded_by is null)
  with check (my_role() = 'admin' or uploaded_by = auth.uid() or uploaded_by is null);
create policy "staff delete meta" on report_meta for delete
  using (my_role() = 'admin' or uploaded_by = auth.uid());

-- staff names for "uploaded by ..." labels (no signatures included)
create or replace function staff_directory() returns table (id uuid, full_name text, role text)
language plpgsql security definer stable set search_path = public as $$
begin
  if my_role() not in ('admin','teacher','principal') then raise exception 'staff only'; end if;
  return query select p.id, p.full_name, p.role from profiles p where p.role in ('admin','teacher','principal');
end $$;

-- your own saved signature and display name (shown next to your signature on reports)
create or replace function set_my_signature(p_signature text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'Please sign in first.'; end if;
  if length(coalesce(p_signature,'')) > 1500000 then raise exception 'That signature image is too large. Please draw it again.'; end if;
  update profiles set signature = nullif(p_signature, '') where id = auth.uid();
end $$;

create or replace function set_my_name(p_name text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'Please sign in first.'; end if;
  update profiles set full_name = nullif(trim(coalesce(p_name,'')), '') where id = auth.uid();
end $$;

-- sign (or clear, with an empty signature) the teacher or principal line of one report
create or replace function sign_report(p_student uuid, p_term text, p_session text, p_kind text, p_signature text) returns void
language plpgsql security definer set search_path = public as $$
declare r text := my_role(); owner uuid; tby uuid; pby uuid; nm text;
begin
  if r not in ('admin','teacher','principal') then raise exception 'staff only'; end if;
  if p_kind not in ('teacher','principal') then raise exception 'bad signature kind'; end if;
  if length(coalesce(p_signature,'')) > 1500000 then raise exception 'That signature image is too large. Please draw it again.'; end if;
  select full_name into nm from profiles where id = auth.uid();
  select uploaded_by, teacher_signed_by, principal_signed_by into owner, tby, pby
    from report_meta where student_id = p_student and term = p_term and session = p_session;
  if not found then
    if p_kind = 'teacher' and r not in ('teacher','admin') then raise exception 'Only a teacher or admin can sign the class teacher line.'; end if;
    if p_kind = 'principal' and r not in ('principal','admin') then raise exception 'Only the principal or an admin can sign the principal line.'; end if;
    insert into report_meta(student_id, term, session, uploaded_by,
      teacher_signature, teacher_signed_by, teacher_signed_at, teacher_signed_name,
      principal_signature, principal_signed_by, principal_signed_at, principal_signed_name)
    values (p_student, p_term, p_session, case when p_kind = 'teacher' then auth.uid() else null end,
      case when p_kind = 'teacher' then nullif(p_signature,'') end,
      case when p_kind = 'teacher' and coalesce(p_signature,'') <> '' then auth.uid() end,
      case when p_kind = 'teacher' and coalesce(p_signature,'') <> '' then now() end,
      case when p_kind = 'teacher' and coalesce(p_signature,'') <> '' then nm end,
      case when p_kind = 'principal' then nullif(p_signature,'') end,
      case when p_kind = 'principal' and coalesce(p_signature,'') <> '' then auth.uid() end,
      case when p_kind = 'principal' and coalesce(p_signature,'') <> '' then now() end,
      case when p_kind = 'principal' and coalesce(p_signature,'') <> '' then nm end);
    return;
  end if;
  if p_kind = 'teacher' then
    if r = 'principal' then raise exception 'Principals sign the principal line, not the class teacher line.'; end if;
    if r = 'teacher' and owner is not null and owner <> auth.uid() then
      raise exception 'Only the teacher who created this report (or an admin) can sign it.';
    end if;
    if tby is not null and tby <> auth.uid() and r <> 'admin' then
      raise exception 'This report was already signed by another teacher. Ask an admin to clear it first.';
    end if;
    update report_meta set
      teacher_signature = nullif(p_signature,''), teacher_signed_by = case when coalesce(p_signature,'') = '' then null else auth.uid() end,
      teacher_signed_at = case when coalesce(p_signature,'') = '' then null else now() end,
      teacher_signed_name = case when coalesce(p_signature,'') = '' then null else nm end
    where student_id = p_student and term = p_term and session = p_session;
  else
    if r = 'teacher' then raise exception 'Only the principal or an admin can sign the principal line.'; end if;
    if pby is not null and pby <> auth.uid() and r <> 'admin' then
      raise exception 'This report was already signed by another principal. Ask an admin to clear it first.';
    end if;
    update report_meta set
      principal_signature = nullif(p_signature,''), principal_signed_by = case when coalesce(p_signature,'') = '' then null else auth.uid() end,
      principal_signed_at = case when coalesce(p_signature,'') = '' then null else now() end,
      principal_signed_name = case when coalesce(p_signature,'') = '' then null else nm end
    where student_id = p_student and term = p_term and session = p_session;
  end if;
end $$;

-- the principal's comment is set by the principal (or an admin), whoever owns the rest of the report
create or replace function save_principal_comment(p_student uuid, p_term text, p_session text, p_comment text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if my_role() not in ('principal','admin') then raise exception 'The principal''s comment is set by the principal or an admin.'; end if;
  insert into report_meta(student_id, term, session, principal_remark)
  values (p_student, p_term, p_session, p_comment)
  on conflict (student_id, term, session) do update set principal_remark = excluded.principal_remark;
end $$;

-- class positions are worked out for the whole class, so any teacher/admin can run this;
-- it only updates position/number-in-class/class-average, never scores, remarks or signatures
create or replace function compute_class(p_class text, p_term text, p_session text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if my_role() not in ('admin','teacher') then raise exception 'staff only'; end if;
  with a as (
    select s.id sid, avg(r.ca1 + r.ca2 + r.exam) av
    from students s join results r on r.student_id = s.id and r.term = p_term and r.session = p_session
    where s.class = p_class group by s.id),
  b as (select sid, rank() over (order by av desc) rk, count(*) over () n, avg(av) over () cav from a)
  insert into report_meta(student_id, term, session, position, num_in_class, class_avg)
  select sid, p_term, p_session, rk, n, round(cav, 1) from b
  on conflict (student_id, term, session) do update
    set position = excluded.position, num_in_class = excluded.num_in_class, class_avg = excluded.class_avg;
end $$;

-- allow the principal role when an admin sets staff roles
create or replace function set_role(p_email text, p_role text) returns void
language plpgsql security definer set search_path = public as $$
declare uid uuid;
begin
  if my_role() <> 'admin' then raise exception 'admin only'; end if;
  if p_role not in ('teacher','admin','parent','principal') then raise exception 'bad role'; end if;
  select id into uid from auth.users where lower(email) = lower(trim(p_email));
  if uid is null then raise exception 'No account with that email. They must create an account first.'; end if;
  insert into profiles(id, role) values (uid, p_role) on conflict (id) do update set role = excluded.role;
end $$;

notify pgrst, 'reload schema';
