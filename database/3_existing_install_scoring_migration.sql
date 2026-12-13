-- Run this ONCE in Supabase > SQL Editor if you already ran schema.sql earlier.
-- Changes scoring to: 1st CA (max 20) + 2nd CA (max 10) + Exam (max 70) = 100.
-- Any test scores entered earlier have their old single CA column removed.

do $$
declare c record;
begin
  for c in select conname from pg_constraint where conrelid = 'public.results'::regclass and contype = 'c' loop
    execute format('alter table public.results drop constraint %I', c.conname);
  end loop;
end $$;

alter table results add column if not exists ca1 numeric not null default 0;
alter table results add column if not exists ca2 numeric not null default 0;
alter table results drop column if exists ca;

alter table results add constraint results_ca1_check check (ca1 between 0 and 20);
alter table results add constraint results_ca2_check check (ca2 between 0 and 10);
alter table results add constraint results_exam_check check (exam between 0 and 70);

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

notify pgrst, 'reload schema';
