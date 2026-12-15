-- Françella French Academy: core schema
-- One teacher (Lochana) and her students. Every table has row level security;
-- the browser only ever uses the public anon key, so these policies ARE the
-- access control. Keep personal data minimal: a display name and the auth email.

create extension if not exists pgcrypto with schema extensions;

-- ---------------------------------------------------------------------------
-- Types
-- ---------------------------------------------------------------------------
create type public.app_role as enum ('student', 'teacher');
create type public.course_group as enum ('school', 'exam', 'general');
create type public.enrolment_status as enum ('pending', 'active', 'paused', 'declined');

-- ---------------------------------------------------------------------------
-- Profiles (1:1 with auth.users)
-- ---------------------------------------------------------------------------
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  full_name text not null default '' check (char_length(full_name) <= 80),
  role public.app_role not null default 'student',
  is_demo boolean not null default false,
  created_at timestamptz not null default now()
);
comment on table public.profiles is 'Minimal student/teacher profile. Email lives in auth.users only.';

-- New sign-ups always become students. The teacher role is granted with
-- `npm run make-teacher` (service key) or SQL, never from the browser.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, full_name, is_demo)
  values (
    new.id,
    left(coalesce(new.raw_user_meta_data ->> 'full_name', ''), 80),
    coalesce((new.raw_app_meta_data ->> 'is_demo')::boolean, false)
  );
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

create or replace function public.is_teacher()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles
    where id = (select auth.uid()) and role = 'teacher'
  );
$$;

-- ---------------------------------------------------------------------------
-- Catalogue: courses -> modules -> lessons
-- ---------------------------------------------------------------------------
create table public.courses (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9-]+$'),
  title text not null,
  grp public.course_group not null,
  level_label text not null default '',
  summary text not null default '',
  sort_order int not null default 0,
  is_published boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.modules (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references public.courses (id) on delete cascade,
  title text not null,
  summary text not null default '',
  position int not null default 0,
  is_published boolean not null default false,
  is_demo boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index modules_course_idx on public.modules (course_id, position);

create table public.lessons (
  id uuid primary key default gen_random_uuid(),
  module_id uuid not null references public.modules (id) on delete cascade,
  course_id uuid not null references public.courses (id) on delete cascade,
  title text not null,
  summary text not null default '',
  position int not null default 0,
  -- Media lives in the private `course-media` bucket under lessons/<lesson id>/...
  video_path text,
  captions_path text,
  transcript text not null default '',
  worksheet_path text,
  worksheet_name text,
  duration_sec int,
  media_credit text not null default '',
  is_preview boolean not null default false,
  is_published boolean not null default false,
  is_demo boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index lessons_module_idx on public.lessons (module_id, position);
create index lessons_course_idx on public.lessons (course_id);

-- Keep lessons.course_id in step with its module (used by access checks).
create or replace function public.sync_lesson_course()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  select m.course_id into new.course_id from public.modules m where m.id = new.module_id;
  new.updated_at := now();
  return new;
end;
$$;
create trigger lessons_sync_course
  before insert or update on public.lessons
  for each row execute function public.sync_lesson_course();

create table public.lesson_vocab (
  id uuid primary key default gen_random_uuid(),
  lesson_id uuid not null references public.lessons (id) on delete cascade,
  position int not null default 0,
  french text not null,
  english text not null,
  example_fr text not null default '',
  example_en text not null default ''
);
create index lesson_vocab_lesson_idx on public.lesson_vocab (lesson_id, position);

create table public.quizzes (
  id uuid primary key default gen_random_uuid(),
  lesson_id uuid not null unique references public.lessons (id) on delete cascade,
  title text not null default 'Quick check',
  pass_mark int not null default 60 check (pass_mark between 0 and 100)
);

create table public.quiz_questions (
  id uuid primary key default gen_random_uuid(),
  quiz_id uuid not null references public.quizzes (id) on delete cascade,
  position int not null default 0,
  prompt text not null,
  kind text not null default 'choice' check (kind in ('choice', 'text')),
  options text[] not null default '{}'
);
create index quiz_questions_quiz_idx on public.quiz_questions (quiz_id, position);

-- Answer keys are teacher-only; students learn the answers from submit_quiz().
create table public.quiz_keys (
  question_id uuid primary key references public.quiz_questions (id) on delete cascade,
  correct text not null,          -- option text, or accepted answers separated by |
  explanation text not null default ''
);

create table public.dictations (
  id uuid primary key default gen_random_uuid(),
  lesson_id uuid not null unique references public.lessons (id) on delete cascade,
  instructions text not null default 'Listen, then type exactly what you hear.',
  audio_path text
);

create table public.dictation_keys (
  dictation_id uuid primary key references public.dictations (id) on delete cascade,
  text text not null
);

-- ---------------------------------------------------------------------------
-- Enrolment and learning records
-- ---------------------------------------------------------------------------
create table public.enrolments (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references public.courses (id) on delete cascade,
  student_id uuid not null references public.profiles (id) on delete cascade,
  status public.enrolment_status not null default 'pending',
  note text not null default '' check (char_length(note) <= 500),
  requested_at timestamptz not null default now(),
  decided_at timestamptz,
  unique (course_id, student_id)
);
create index enrolments_student_idx on public.enrolments (student_id);

create table public.lesson_progress (
  student_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  lesson_id uuid not null references public.lessons (id) on delete cascade,
  position_sec numeric(10, 2) not null default 0 check (position_sec >= 0),
  completed_at timestamptz,
  updated_at timestamptz not null default now(),
  primary key (student_id, lesson_id)
);

create table public.quiz_attempts (
  id uuid primary key default gen_random_uuid(),
  quiz_id uuid not null references public.quizzes (id) on delete cascade,
  student_id uuid not null references public.profiles (id) on delete cascade,
  answers jsonb not null default '{}',
  score int not null,
  total int not null,
  created_at timestamptz not null default now()
);
create index quiz_attempts_student_idx on public.quiz_attempts (student_id, created_at desc);

create table public.submissions (
  id uuid primary key default gen_random_uuid(),
  lesson_id uuid not null references public.lessons (id) on delete cascade,
  student_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  kind text not null check (kind in ('dictation', 'worksheet', 'note')),
  body text not null default '' check (char_length(body) <= 5000),
  file_path text,
  score int,
  total int,
  feedback text,
  feedback_at timestamptz,
  created_at timestamptz not null default now()
);
create index submissions_student_idx on public.submissions (student_id, created_at desc);

create table public.class_sessions (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references public.courses (id) on delete cascade,
  title text not null,
  starts_at timestamptz not null,
  duration_min int not null default 60 check (duration_min between 10 and 300),
  join_url text check (join_url is null or join_url ~ '^https://'),
  notes text not null default '',
  is_demo boolean not null default false,
  created_at timestamptz not null default now()
);
create index class_sessions_course_idx on public.class_sessions (course_id, starts_at);

create table public.announcements (
  id uuid primary key default gen_random_uuid(),
  course_id uuid references public.courses (id) on delete cascade, -- null = every student
  title text not null,
  body text not null default '',
  is_demo boolean not null default false,
  created_at timestamptz not null default now()
);

-- Le Carnet Françella: each student's private vocabulary notebook.
create table public.carnet_entries (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  french text not null check (char_length(french) between 1 and 120),
  english text not null default '' check (char_length(english) <= 200),
  example_fr text not null default '' check (char_length(example_fr) <= 300),
  example_en text not null default '' check (char_length(example_en) <= 300),
  lesson_id uuid references public.lessons (id) on delete set null,
  box smallint not null default 1 check (box between 1 and 5),
  due_on date not null default current_date,
  created_at timestamptz not null default now(),
  unique (student_id, french)
);

-- ---------------------------------------------------------------------------
-- Access helpers
-- ---------------------------------------------------------------------------
create or replace function public.has_course_access(p_course_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.is_teacher() or exists (
    select 1 from public.enrolments e
    where e.course_id = p_course_id
      and e.student_id = (select auth.uid())
      and e.status = 'active'
  );
$$;

-- Can the current visitor (anon or signed in) see this lesson and its media?
create or replace function public.can_view_lesson(p_lesson_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.is_teacher() or exists (
    select 1
    from public.lessons l
    join public.modules m on m.id = l.module_id
    join public.courses c on c.id = l.course_id
    where l.id = p_lesson_id
      and l.is_published and m.is_published and c.is_published
      and (l.is_preview or public.has_course_access(c.id))
  );
$$;

-- Storage paths look like lessons/<lesson uuid>/<file>; tolerate anything else.
create or replace function public.can_view_media(p_object_name text)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_parts text[] := string_to_array(p_object_name, '/');
begin
  if public.is_teacher() then
    return true;
  end if;
  if array_length(v_parts, 1) < 3 or v_parts[1] <> 'lessons'
     or v_parts[2] !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    return false;
  end if;
  return public.can_view_lesson(v_parts[2]::uuid);
end;
$$;

-- ---------------------------------------------------------------------------
-- Row level security
-- ---------------------------------------------------------------------------
alter table public.profiles enable row level security;
alter table public.courses enable row level security;
alter table public.modules enable row level security;
alter table public.lessons enable row level security;
alter table public.lesson_vocab enable row level security;
alter table public.quizzes enable row level security;
alter table public.quiz_questions enable row level security;
alter table public.quiz_keys enable row level security;
alter table public.dictations enable row level security;
alter table public.dictation_keys enable row level security;
alter table public.enrolments enable row level security;
alter table public.lesson_progress enable row level security;
alter table public.quiz_attempts enable row level security;
alter table public.submissions enable row level security;
alter table public.class_sessions enable row level security;
alter table public.announcements enable row level security;
alter table public.carnet_entries enable row level security;

-- Profiles: you see yourself; the teacher sees everyone. Only the name is editable.
create policy profiles_select on public.profiles for select to authenticated
  using (id = (select auth.uid()) or public.is_teacher());
create policy profiles_update_self on public.profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));
revoke update on public.profiles from anon, authenticated;
grant update (full_name) on public.profiles to authenticated;

-- Courses: published courses are public.
create policy courses_select on public.courses for select to anon, authenticated
  using (is_published or public.is_teacher());
create policy courses_teacher_write on public.courses for all to authenticated
  using (public.is_teacher()) with check (public.is_teacher());

-- Modules: visible to enrolled students (published only) and the teacher.
create policy modules_select on public.modules for select to anon, authenticated
  using (
    public.is_teacher()
    or (is_published and public.has_course_access(course_id))
    or (is_published and exists (
      select 1 from public.lessons l
      where l.module_id = modules.id and l.is_preview and l.is_published
    ))
  );
create policy modules_teacher_write on public.modules for all to authenticated
  using (public.is_teacher()) with check (public.is_teacher());

create policy lessons_select on public.lessons for select to anon, authenticated
  using (public.can_view_lesson(id));
create policy lessons_teacher_write on public.lessons for all to authenticated
  using (public.is_teacher()) with check (public.is_teacher());

create policy vocab_select on public.lesson_vocab for select to anon, authenticated
  using (public.can_view_lesson(lesson_id));
create policy vocab_teacher_write on public.lesson_vocab for all to authenticated
  using (public.is_teacher()) with check (public.is_teacher());

create policy quizzes_select on public.quizzes for select to authenticated
  using (public.can_view_lesson(lesson_id));
create policy quizzes_teacher_write on public.quizzes for all to authenticated
  using (public.is_teacher()) with check (public.is_teacher());

create policy questions_select on public.quiz_questions for select to authenticated
  using (exists (select 1 from public.quizzes q where q.id = quiz_id and public.can_view_lesson(q.lesson_id)));
create policy questions_teacher_write on public.quiz_questions for all to authenticated
  using (public.is_teacher()) with check (public.is_teacher());

create policy quiz_keys_teacher on public.quiz_keys for all to authenticated
  using (public.is_teacher()) with check (public.is_teacher());

create policy dictations_select on public.dictations for select to authenticated
  using (public.can_view_lesson(lesson_id));
create policy dictations_teacher_write on public.dictations for all to authenticated
  using (public.is_teacher()) with check (public.is_teacher());

create policy dictation_keys_teacher on public.dictation_keys for all to authenticated
  using (public.is_teacher()) with check (public.is_teacher());

-- Enrolments: students request (pending only) and may withdraw a pending request.
create policy enrolments_select on public.enrolments for select to authenticated
  using (student_id = (select auth.uid()) or public.is_teacher());
create policy enrolments_request on public.enrolments for insert to authenticated
  with check (student_id = (select auth.uid()) and status = 'pending' and decided_at is null);
create policy enrolments_withdraw on public.enrolments for delete to authenticated
  using ((student_id = (select auth.uid()) and status = 'pending') or public.is_teacher());
create policy enrolments_teacher_update on public.enrolments for update to authenticated
  using (public.is_teacher()) with check (public.is_teacher());

-- Progress: your own rows, only for lessons you can see.
create policy progress_select on public.lesson_progress for select to authenticated
  using (student_id = (select auth.uid()) or public.is_teacher());
create policy progress_insert on public.lesson_progress for insert to authenticated
  with check (student_id = (select auth.uid()) and public.can_view_lesson(lesson_id));
create policy progress_update on public.lesson_progress for update to authenticated
  using (student_id = (select auth.uid()))
  with check (student_id = (select auth.uid()) and public.can_view_lesson(lesson_id));

-- Quiz attempts are written only by submit_quiz().
create policy attempts_select on public.quiz_attempts for select to authenticated
  using (student_id = (select auth.uid()) or public.is_teacher());

create policy submissions_select on public.submissions for select to authenticated
  using (student_id = (select auth.uid()) or public.is_teacher());
create policy submissions_insert on public.submissions for insert to authenticated
  with check (
    student_id = (select auth.uid()) and kind in ('worksheet', 'note')
    and score is null and feedback is null and feedback_at is null
    and (file_path is null or file_path like (select auth.uid())::text || '/%')
    and public.can_view_lesson(lesson_id)
  );
create policy submissions_teacher_update on public.submissions for update to authenticated
  using (public.is_teacher()) with check (public.is_teacher());

create policy sessions_select on public.class_sessions for select to authenticated
  using (public.has_course_access(course_id));
create policy sessions_teacher_write on public.class_sessions for all to authenticated
  using (public.is_teacher()) with check (public.is_teacher());

create policy announcements_select on public.announcements for select to authenticated
  using (
    public.is_teacher()
    or (course_id is null and exists (
      select 1 from public.enrolments e where e.student_id = (select auth.uid()) and e.status = 'active'))
    or (course_id is not null and public.has_course_access(course_id))
  );
create policy announcements_teacher_write on public.announcements for all to authenticated
  using (public.is_teacher()) with check (public.is_teacher());

create policy carnet_own on public.carnet_entries for all to authenticated
  using (student_id = (select auth.uid()))
  with check (student_id = (select auth.uid()));
