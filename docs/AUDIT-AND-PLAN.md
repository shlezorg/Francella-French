# Audit and plan

## What was there (commit e2dc559)

| Area | Finding |
|---|---|
| Structure | One static page: `index.html` (43 KB), `styles.css` (38 KB), `Script.js` (7 KB), images in `Assets/images/`. No build, served by GitHub Pages at `/Francella-French/`. |
| Enquiries | Every course card and button linked to WhatsApp (`wa.me/94767018670`). No accounts, no stored data. |
| Promises not yet real | “Learning Tools” listed progress tracking, weekly tasks, vocabulary sheets, dictations, level-based activities and reports. None existed. |
| Courses | Six tracks (Grade 1–9, O/L, A/L, A1, A2, IGCSE) as cards with a one-line description; no course pages. |
| Teacher details | Two different wordings of her studies (“BA (Hons) French University of Kelaniya” in the hero, “BA (Hons) Undergraduate in French – University of Kelaniya” elsewhere). |
| Proof | Stats (200+ students, 5+ years, 100% dedication) and three first-name testimonials, unverified. |
| Socials | Facebook, Instagram, YouTube icons linked to the home pages of those sites. Footer email `info@francellafrench.com` (domain not verified). |
| Portrait | `teacher-hero.svg` was **6.6 MB**: a 2536×3660 PNG photo plus a same-size PNG mask, base64-embedded in an SVG, loaded twice per page. |
| Course images | Six 1024×1024 PNGs, 620–800 KB each. |
| Look | Dark navy, glassmorphism, glows and gradients; Inter + Great Vibes from Google Fonts. |
| Accessibility | Icon-only buttons without labels in places, testimonial slider with click-only dots and auto-advance, no reduced-motion handling, no skip link. |

## Decisions

**Backend: Supabase.** One managed service covers email/password auth with password recovery, Postgres for records, private file storage with signed URLs, and row level security so access rules live in the database rather than in the browser. A “simpler” option (Google Forms/Sheets, Firebase Hosting + a form tool, or a CMS) would not give per-student protected video, server-side quiz scoring, or progress that another student can’t read. The free plan covers a pilot; see the README for limits.

**Frontend: no build step.** Plain HTML, CSS and ES modules, with `supabase-js` vendored. This keeps GitHub Pages working exactly as today (serve the branch), and a future developer needs only a text editor. Routing uses real folders for public pages (`/courses/a1/`) and hash routes inside the two apps (`/app/#/lesson/…`), which works under the `/Francella-French/` project path with no server rewrites.

**Access model.**
- Visitors: published catalogue + one free-preview lesson per course (video, captions, vocabulary).
- Students: sign up as `student` (never teacher), request a course (`pending`), and see lessons, media, quizzes, dictations, classes and announcements only for courses with an `active` enrolment.
- Teacher: role granted with `npm run make-teacher` (service key), sees and edits everything.
- Answer keys live in teacher-only tables; `submit_quiz` and `submit_dictation` score on the server and save the attempt.
- Files sit in private buckets; `can_view_media()` gates every signed URL.

**Data kept about students:** display name, auth email, enrolment status and optional note, lesson progress, quiz attempts, dictation/worksheet submissions, their own vocabulary notebook. No phone, school, date of birth or address fields.

## Design direction

A French exercise book rather than a tech product: warm ivory paper, ink-navy text, faint ruled lines and a red margin rule used sparingly, one restrained red accent for actions. Lochana’s portrait sits in an ink-navy arch (her white jacket disappears on ivory, so the dark panel is what makes her the focal point). Glass, glows and gradients are gone except a loading shimmer.

**Tokens** live in `assets/css/tokens.css` and are shared by the public site, the student portal and the teacher dashboard (`main.css` holds the shared components: buttons, cards, tags, fields, notices, tables, tabs, player, flashcards).

| Token | Value | Contrast on ivory |
|---|---|---|
| `--ink` | `#15233f` | 14.6 : 1 |
| `--text-muted` | `#4a5670` | 6.9 : 1 |
| `--red` (text, buttons) | `#b4233a` | 6.1 : 1 (white on red 6.5 : 1) |
| `--red-bright` (rules only) | `#e2324f` | decorative |
| `--whatsapp` | `#0f7a5c` | white text 5.3 : 1 |

### Typography

Two families, both self-hosted Latin subsets (≈197 KB total, cached after first visit).

- **Fraunces** (variable serif) for headings and French examples. It is a soft, slightly old-style serif that sits well beside the hand-drawn Françella logo, looks like a printed workbook, has proper accents (é è ê ë à â ç ù û ô î ï œ « ») and an italic that is perfect for French words inside English sentences.
- **Inter** for interface, body and lesson text. It is the font the site already used, is very legible at 13–15 px on phones, has tabular numbers for scores and times, and clear accented capitals (É, À, Ç).
- **Great Vibes was dropped.** A script face is illegible at small sizes and with accents, and clashed with the logo’s own handwriting. Lochana’s signature line is now set in Fraunces italic.

Tested with real lesson text in slides, captions, quiz options, flashcards and the dictation diff, at 13 px labels and 4.25 rem headings, with French spacing before « : ? ! ».

## Build order

1. Schema, access rules, storage, scoring functions (migrations).
2. Shared tokens, components and the video player.
3. Core flow: free preview → sign up and request → teacher approves → lesson → quiz → resume.
4. Six course pages, catalogue filters, teacher profile.
5. Remaining portal (dictation, worksheets, Le Carnet, classes, announcements, feedback) and dashboard (modules, lessons, media replacement, quizzes, schedule, progress, work review).
6. Demo dataset, tests, docs.
