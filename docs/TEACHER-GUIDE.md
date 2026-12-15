# Teacher guide (for Lochana)

Sign in at **Student login** with your own account. Because your account is the teacher account, you go straight to the dashboard (`/admin/`, worth bookmarking). All times you enter are **Sri Lanka time**.

## Every day: “Today”

- **Enrolment requests.** Each request shows the student’s name, email, course and any note. Press **Approve** to open the course to them, or **Decline**.
- The counters show active enrolments, work waiting for feedback and your next class.

## Adding a lesson (create → check → publish)

1. **Courses & lessons** → open a course.
2. Add a **module** if needed (it starts as a draft), then **Add lesson** inside it.
3. In the lesson editor:
   - Type the title, a one-line summary and, if you have one, the transcript.
   - **Upload video** (MP4, under 50 MB). Uploading again **replaces** the old video and deletes the old file.
   - Optional: French **captions** (`.vtt`), a **worksheet** (PDF), **vocabulary** words with an example sentence, a **dictation** (text + MP3), and **quiz** questions with explanations.
4. Press **Preview as student**. A new tab shows exactly what students see, with a yellow “Teacher preview” bar. Nothing you do there is saved.
5. Press **Publish lesson**. If the module is still a draft, publish the module too (on the course page). Only students with an approved place see it.

Use the ↑ ↓ arrows on the course page to reorder modules and lessons. **Unpublish** hides a lesson again without deleting anything.

**Free preview:** tick “Free preview” on one lesson per course. Anyone can watch it on the public course page without signing in. Untick it on the sample lesson once your own preview is ready.

## Video tips

- Record in landscape. Export as **MP4 (H.264), 720p**. At 720p about 1–1.5 Mbit/s is plenty for a talking-head lesson and keeps a 10-minute lesson around 75–110 MB, so split long lessons into parts or compress them to fit under 50 MB.
- Free tool: HandBrake → preset “Fast 720p30”, then lower the quality slider until the file is under 50 MB.
- Captions: YouTube Studio or Subtitle Edit can export `.vtt`. If you don’t have captions, paste the transcript instead; students can read along.

## Students

- **Students** lists every account, their course access, lessons completed and average quiz score. Change the access dropdown to **paused** to hide a course from someone without losing their progress, or back to **active**.
- Click a name to see their lessons, quiz attempts and handed-in work.

## Work to review

Dictations (with an automatic word score) and uploaded worksheets appear here. Write feedback and press **Send feedback**; it appears on the student’s dashboard.

## Classes and announcements

- **Class schedule:** choose the course, date and time (Sri Lanka time), length and the Zoom/Meet/Teams link. Only students with access to that course see the link. Students abroad also see their own local time.
- **Announcements:** to one course, or to all enrolled students.

## Removing the sample content

The sample module in each course is marked **Sample**. When your own lessons are ready, the developer runs `npm run demo:remove` (or you unpublish the sample modules).
