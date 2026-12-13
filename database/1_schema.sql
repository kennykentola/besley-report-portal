-- School report sheets: run this once in Supabase > SQL Editor

create table profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  role text not null check (role in ('admin','teacher','parent')),
  full_name text
);
create table students (
  id uuid primary key default gen_random_uuid(),
  admission_no text unique not null,
  name text not null,
  class text not null
);
create table parent_students (
  parent_id uuid references profiles(id) on delete cascade,
  student_id uuid references students(id) on delete cascade,
  primary key (parent_id, student_id)
);
create table results (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references students(id) on delete cascade,
  term text not null, session text not null, subject text not null,
  ca1 numeric not null default 0 check (ca1 between 0 and 20),
  ca2 numeric not null default 0 check (ca2 between 0 and 10),
  exam numeric not null default 0 check (exam between 0 and 70),
  unique (student_id, term, session, subject)
);
create table report_meta (
  student_id uuid not null references students(id) on delete cascade,
  term text not null, session text not null,
  position int, num_in_class int, class_avg numeric,
  times_opened int, times_present int,
  teacher_remark text, principal_remark text,
  published boolean not null default false,
  primary key (student_id, term, session)
);

-- helper: current user's role (security definer avoids RLS recursion)
create or replace function my_role() returns text
language sql security definer stable set search_path = public as
$$ select role from profiles where id = auth.uid() $$;

alter table profiles enable row level security;
alter table students enable row level security;
alter table parent_students enable row level security;
alter table results enable row level security;
alter table report_meta enable row level security;

-- profiles
create policy "own profile" on profiles for select using (id = auth.uid() or my_role() = 'admin');
create policy "admin manages profiles" on profiles for all using (my_role() = 'admin') with check (my_role() = 'admin');

-- staff (teacher/admin) can read and write school data
create policy "staff students" on students for all using (my_role() in ('admin','teacher')) with check (my_role() in ('admin','teacher'));
create policy "staff results" on results for all using (my_role() in ('admin','teacher')) with check (my_role() in ('admin','teacher'));
create policy "staff meta" on report_meta for all using (my_role() in ('admin','teacher')) with check (my_role() in ('admin','teacher'));
create policy "admin links" on parent_students for all using (my_role() = 'admin') with check (my_role() = 'admin');

-- parents: ONLY their own linked children, ONLY published reports
create policy "parent sees own link" on parent_students for select using (parent_id = auth.uid());
create policy "parent sees own children" on students for select using (
  exists (select 1 from parent_students ps where ps.student_id = students.id and ps.parent_id = auth.uid()));
create policy "parent sees published meta" on report_meta for select using (
  published and exists (select 1 from parent_students ps where ps.student_id = report_meta.student_id and ps.parent_id = auth.uid()));
create policy "parent sees published results" on results for select using (
  exists (select 1 from parent_students ps
          join report_meta rm on rm.student_id = ps.student_id
          where ps.parent_id = auth.uid() and ps.student_id = results.student_id
            and rm.term = results.term and rm.session = results.session and rm.published));

-- admin: link a parent (by email) to a child (by admission number)
create or replace function link_parent(p_email text, p_adm text) returns void
language plpgsql security definer set search_path = public as $$
declare uid uuid; sid uuid;
begin
  if my_role() <> 'admin' then raise exception 'admin only'; end if;
  select id into uid from auth.users where lower(email) = lower(p_email);
  if uid is null then raise exception 'No account for that email. Create the parent in Supabase > Authentication first.'; end if;
  select id into sid from students where admission_no = p_adm;
  if sid is null then raise exception 'No student with that admission number'; end if;
  insert into profiles(id, role) values (uid, 'parent') on conflict (id) do nothing;
  insert into parent_students values (uid, sid) on conflict do nothing;
end $$;

-- staff: compute position, number in class and class average for one class/term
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

-- FIRST ADMIN: create your own user in Authentication > Users, then run (with your email):
-- insert into profiles(id, role, full_name) select id, 'admin', 'Your Name' from auth.users where email = 'you@example.com';
