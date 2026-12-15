-- Françella: server-side scoring, teacher roster, storage buckets and the course catalogue.

-- ---------------------------------------------------------------------------
-- Quiz scoring. Keys never leave the database until after an attempt is saved.
-- p_answers: {"<question uuid>": "answer text", ...}
-- ---------------------------------------------------------------------------
create or replace function public.normalise_answer(p text)
returns text
language sql
immutable
set search_path = ''
as $$
  select regexp_replace(
    regexp_replace(lower(trim(coalesce(p, ''))), '[’`]', '''', 'g'),
    '\s+', ' ', 'g');
$$;

create or replace function public.submit_quiz(p_quiz_id uuid, p_answers jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_lesson uuid;
  v_score int := 0;
  v_total int := 0;
  v_results jsonb := '[]'::jsonb;
  v_q record;
  v_given text;
  v_ok boolean;
  v_attempt uuid;
begin
  if v_uid is null then
    raise exception 'Sign in to submit a quiz' using errcode = '42501';
  end if;
  select lesson_id into v_lesson from public.quizzes where id = p_quiz_id;
  if v_lesson is null or not public.can_view_lesson(v_lesson) then
    raise exception 'Quiz not available' using errcode = '42501';
  end if;

  for v_q in
    select qq.id, qq.prompt, qq.kind, k.correct, k.explanation
    from public.quiz_questions qq
    join public.quiz_keys k on k.question_id = qq.id
    where qq.quiz_id = p_quiz_id
    order by qq.position
  loop
    v_total := v_total + 1;
    v_given := left(coalesce(p_answers ->> v_q.id::text, ''), 300);
    v_ok := public.normalise_answer(v_given) = any (
      select public.normalise_answer(x) from unnest(string_to_array(v_q.correct, '|')) as x);
    if v_ok then v_score := v_score + 1; end if;
    v_results := v_results || jsonb_build_object(
      'question_id', v_q.id,
      'correct', v_ok,
      'given', v_given,
      'answer', split_part(v_q.correct, '|', 1),
      'explanation', v_q.explanation);
  end loop;

  if v_total = 0 then
    raise exception 'This quiz has no questions yet';
  end if;

  insert into public.quiz_attempts (quiz_id, student_id, answers, score, total)
  values (p_quiz_id, v_uid, coalesce(p_answers, '{}'::jsonb), v_score, v_total)
  returning id into v_attempt;

  return jsonb_build_object('attempt_id', v_attempt, 'score', v_score, 'total', v_total, 'results', v_results);
end;
$$;

-- ---------------------------------------------------------------------------
-- Dictation: word-level longest-common-subsequence score, saved as a submission
-- so Lochana can add feedback.
-- ---------------------------------------------------------------------------
create or replace function public.dictation_words(p text)
returns text[]
language sql
immutable
set search_path = ''
as $$
  select coalesce(array_remove(regexp_split_to_array(
    regexp_replace(public.normalise_answer(p), '[^[:alnum:]'' -]+', ' ', 'g'), '[\s]+'), ''), '{}');
$$;

create or replace function public.submit_dictation(p_dictation_id uuid, p_text text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_lesson uuid;
  v_key text;
  a text[];
  b text[];
  n int; m int; i int; j int;
  prev int[]; cur int[];
  v_lcs int;
  v_sub uuid;
begin
  if v_uid is null then
    raise exception 'Sign in to submit a dictation' using errcode = '42501';
  end if;
  select d.lesson_id, k.text into v_lesson, v_key
  from public.dictations d join public.dictation_keys k on k.dictation_id = d.id
  where d.id = p_dictation_id;
  if v_lesson is null or not public.can_view_lesson(v_lesson) then
    raise exception 'Dictation not available' using errcode = '42501';
  end if;

  a := public.dictation_words(v_key);
  b := public.dictation_words(left(coalesce(p_text, ''), 2000));
  n := coalesce(array_length(a, 1), 0);
  m := coalesce(array_length(b, 1), 0);
  prev := array_fill(0, array[m + 1]);
  for i in 1..n loop
    cur := array_fill(0, array[m + 1]);
    for j in 1..m loop
      if a[i] = b[j] then
        cur[j + 1] := prev[j] + 1;
      else
        cur[j + 1] := greatest(prev[j + 1], cur[j]);
      end if;
    end loop;
    prev := cur;
  end loop;
  v_lcs := coalesce(prev[m + 1], 0);

  insert into public.submissions (lesson_id, student_id, kind, body, score, total)
  values (v_lesson, v_uid, 'dictation', left(coalesce(p_text, ''), 2000), v_lcs, n)
  returning id into v_sub;

  return jsonb_build_object('submission_id', v_sub, 'score', v_lcs, 'total', n, 'expected', v_key);
end;
$$;

-- ---------------------------------------------------------------------------
-- Teacher roster: names and emails of students who have asked to join.
-- ---------------------------------------------------------------------------
create or replace function public.teacher_roster()
returns table (student_id uuid, full_name text, email text, joined_at timestamptz)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.is_teacher() then
    raise exception 'Teacher only' using errcode = '42501';
  end if;
  return query
    select p.id, p.full_name, u.email::text, p.created_at
    from public.profiles p
    join auth.users u on u.id = p.id
    where p.role = 'student'
    order by p.full_name;
end;
$$;

revoke execute on function public.submit_quiz(uuid, jsonb) from anon, public;
revoke execute on function public.submit_dictation(uuid, text) from anon, public;
revoke execute on function public.teacher_roster() from anon, public;
grant execute on function public.submit_quiz(uuid, jsonb) to authenticated;
grant execute on function public.submit_dictation(uuid, text) to authenticated;
grant execute on function public.teacher_roster() to authenticated;

-- ---------------------------------------------------------------------------
-- Storage: both buckets are private; files are reached through short-lived
-- signed URLs that these policies gate.
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('course-media', 'course-media', false, 52428800,
   array['video/mp4', 'video/webm', 'audio/mpeg', 'audio/mp4', 'text/vtt', 'application/pdf']),
  ('submissions', 'submissions', false, 10485760,
   array['application/pdf', 'image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

create policy "course media: read if lesson visible" on storage.objects
  for select to anon, authenticated
  using (bucket_id = 'course-media' and public.can_view_media(name));

create policy "course media: teacher uploads" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'course-media' and public.is_teacher());

create policy "course media: teacher updates" on storage.objects
  for update to authenticated
  using (bucket_id = 'course-media' and public.is_teacher());

create policy "course media: teacher deletes" on storage.objects
  for delete to authenticated
  using (bucket_id = 'course-media' and public.is_teacher());

-- submissions/<student uuid>/<file>
create policy "submissions: student uploads own" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'submissions' and (storage.foldername(name))[1] = (select auth.uid())::text);

create policy "submissions: owner or teacher reads" on storage.objects
  for select to authenticated
  using (bucket_id = 'submissions'
         and ((storage.foldername(name))[1] = (select auth.uid())::text or public.is_teacher()));

-- ---------------------------------------------------------------------------
-- The six Françella course tracks (real catalogue, not demo data).
-- ---------------------------------------------------------------------------
insert into public.courses (slug, title, grp, level_label, summary, sort_order) values
  ('grade-1-9', 'Grade 1–9 French', 'school', 'Grades 1–9',
   'A strong, friendly foundation for young learners.', 1),
  ('ol', 'O/L French', 'exam', 'G.C.E. Ordinary Level',
   'Exam-oriented preparation for O/L students.', 2),
  ('al', 'A/L French', 'exam', 'G.C.E. Advanced Level',
   'Master French for the Advanced Level examination.', 3),
  ('a1', 'A1 Beginner French', 'general', 'CEFR A1',
   'Start your French journey from the very first bonjour.', 4),
  ('a2', 'A2 French', 'general', 'CEFR A2',
   'Build confidence and move beyond the basics.', 5),
  ('igcse', 'IGCSE French', 'exam', 'Cambridge IGCSE',
   'Focused preparation for the Cambridge IGCSE French syllabus.', 6)
on conflict (slug) do nothing;
