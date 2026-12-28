---
status: final
stepsCompleted: [step-01-validate-prerequisites, step-02-design-epics, step-03-create-stories]
inputDocuments:
  - _bmad-output/planning-artifacts/prds/prd-Web_TrainingSanctum-2026-10-29/prd.md
  - _bmad-output/planning-artifacts/architecture/architecture-Web_TrainingSanctum-2026-11-01/ARCHITECTURE-SPINE.md
  - _bmad-output/planning-artifacts/ux-designs/ux-Web_TrainingSanctum-2026-10-29/DESIGN.md
  - _bmad-output/planning-artifacts/ux-designs/ux-Web_TrainingSanctum-2026-10-29/EXPERIENCE.md
---

# Training Sanctum — Flashcards - Epic Breakdown

## Overview

This document provides the complete epic and story breakdown for Training Sanctum — Flashcards, decomposing the requirements from the PRD, UX Design (DESIGN.md + EXPERIENCE.md), and Architecture Spine into implementable stories.

## Requirements Inventory

### Functional Requirements

FR-1: User authentication — a user can create an account and log in/out with email and password. Unauthenticated requests to any card/flashcard/folder/review endpoint are rejected; all persisted data is scoped to `user_id`. Users have a `role` (`user` or `admin`, admin seeded from `ADMIN_EMAILS` only); `/api/admin/**` returns `403` to a non-admin; a disabled account cannot log in and its sessions are revoked. *(Sprint Change 2026-11-14d.)*

FR-2: Session persistence — a logged-in user stays authenticated across browser sessions until explicit logout or expiry (30-day sliding window per architecture). Concurrent sessions from multiple devices are permitted, last-write-wins on Scheduling Record updates.

FR-3: Create and edit cards — a user can create/edit a Card with fields: Term, Definition, Example Sentence, Context/Collocation, Part of Speech. Term and Definition are required; others optional. Full Unicode (IPA, accented characters, non-Latin scripts) must be accepted and rendered correctly. Cards are always created inside a Folder via "Add cards", which offers two modes: Manual (Quizlet-style multi-row editor) and Import (FR-6/FR-7).

FR-4: Delete a card — a user can delete a Card, which removes both its Scheduling Records and review history from the due queue immediately.

FR-5: Class, Folder & Flashcard CRUD — fixed hierarchy Class → Folder → Flashcard → Card. A user can create/rename/delete Classes, Folders (always in exactly one Class) and Flashcards (named sets, name only, always in exactly one Folder, name unique per Folder case-insensitively), and move a Flashcard to any Folder, in any Class. Every Card is in exactly one Flashcard. Every Class has one built-in "Unsorted" Folder that cannot be renamed or deleted. Deleting a Folder: move its Flashcards to the Class's Unsorted (default) or delete them with their Cards. Deleting a Flashcard: confirmation names it and its Card count; its Cards and Scheduling Records are removed. Deleting a Class: move all its Folders to another Class (default; Unsorted Flashcards merge into the target's Unsorted, name clashes get " (2)") or delete everything after typing the Class name. All deletes are atomic. No sub-folders, no sub-classes. Each Class has one of five colours (new Classes take the next in order; changeable; Folders and Flashcards show it; part of export and restore). *(Sprint Change 2026-11-14b.)*

FR-6: Paste import — inside a Flashcard's Add cards → Import → Paste, a user pastes line-delimited term/definition pairs (delimiter chosen per import) and presses Preview; the lines open in the import review editor (the Manual-mode row editor, rows labelled with source line numbers, no column mapping), where malformed rows show an inline reason and duplicates of the Flashcard's existing Terms (case-insensitive, trimmed) are flagged as "will be skipped". The user edits or removes rows, then Save commits: valid rows are created, still-invalid rows and still-duplicate rows are reported, never silently dropped or duplicated. Under 5 seconds of system time (Preview + Save, excluding editing time). Results: Created / Duplicates skipped / Errors.

FR-7: CSV/Excel import — upload a CSV/Excel file, map its columns to the five Card fields, then review the mapped rows in the same import review editor before Save. Same inline errors, duplicate flagging, row removal, re-check at Save, 5-second system-time budget and three-group results as FR-6.

FR-8: SM-2 scheduling per direction — the system computes the next `interval`, `repetitions`, and `ease_factor` for a Scheduling Record using the classical SM-2 algorithm, independently per Recall Direction. New Scheduling Record defaults: `ease_factor = 2.5`, `repetitions = 0`. Learning-phase intervals: Step 1 = 1 day, Step 2 = 6 days, then EF-driven. "Again" (quality 1) resets `repetitions` to 0, restarts learning steps, and does not change `ease_factor`. `ease_factor` floors at 1.3. At equal `repetitions`, Hard/Good/Easy produce an identical next interval, diverging only in resulting `ease_factor`. Grade-to-quality mapping: Again=1, Hard=3, Good=4, Easy=5. Grading one direction does not alter the other direction's Scheduling Record. Must match the worked fixtures in the PRD addendum exactly.

FR-9: Due-queue review — the system presents due Scheduling Records of learned Cards (per-direction) one at a time: prompt, then flip, then Grade capture. Records of Unlearned Cards never appear in Review. A Card due in both directions appears as two separate, independently-gradable queue entries. Default scope is all Classes; a session can also be scoped to one Class or one Folder ("Review this class/folder"); a Flashcard's graded entry point is Learn (FR-17). Entries ordered oldest-due-first. Fully keyboard-operable (Space or click flips either way; 1–4 or J/K/L/; grades once the answer has been shown). Grading and advancing renders with sub-100ms perceived transition latency under rapid input.

FR-10: Removed (Sprint Change 2026-11-13) — superseded by FR-17; new Cards are introduced only through Learn, so there is no daily cap.

FR-11: Focus mode — during an active Review Session, navigation, sidebar, realm badge, and other non-essential chrome are hidden; only the card and recall controls are visible. Exiting review restores normal navigation.

FR-12: Cultivation progression — the system keeps a total XP per user and derives a Cultivation Realm and Stage from it on a fixed 90-level ladder in four Bộ (Ngưng Khí · Tầng 1 … Đạp Thiên Cảnh; PRD addendum), shown outside active review. XP changes only by claiming a Daily Quest or by settling a past day; it never goes below 0, and a penalty can demote by stages or realms. Realm names are in Vietnamese. Quest days share the `User.timezone` local-day basis with `next_review_date`. (Replaces Streak, Sprint Change 2026-11-14.)

FR-13: Data export/backup — an **admin** can export one selected user's full Class/Folder/Flashcard/Card structure + Card + Scheduling Record + cultivation history (XP, quest days, XP events) to a portable JSON format on demand, sufficient to reconstruct state.

FR-14: Restore from backup — an **admin** can import a previously-exported FR-13 JSON file into one selected user's account to fully reconstruct that user's data (both Scheduling Records per Card, cultivation history). Restoring into an account with existing data requires explicit confirmation naming the target user (default: replace, never silent merge/overwrite). After a restore every day up to yesterday counts as settled (no gap penalty).

FR-15: Progress & stats view — a user can view a stats screen (outside active review) showing realm and stage, total XP, XP progress and XP history, today's Daily Quests, total Cards (learned / unlearned), and a simple visualization of the SM-2 retention curve (distribution of Scheduling Records by current interval, or review-outcome history) per Recall Direction. Reflects latest graded state without requiring a page reload tied to a specific session.

FR-16: Flashcard card viewer — the Flashcard page shows a card viewer above its Cards list: every Card one at a time in list order, Term side first; Space or click/tap flips either way; ← / → (buttons and arrow keys) move between Cards with a mono "X / N" counter, no wrap-around, shuffle or autoplay; keys ignored in fields and open panels/modals; viewing never changes scheduling; hidden on an empty Flashcard.

FR-17: Learn session — a "Learn" button below the viewer starts a graded session for that Flashcard (same session screen, keys, grade write path and focus mode as Review): its unlearned records first (studied directions, graded independently), then its learned, due records in studied directions. A record is learned once graded; it then joins Review on its due date (per direction, FR-18). Learn grades count toward the Learn Flashcards quest (FR-19). An entry graded Again is re-shown at the end of the session until graded Hard/Good/Easy; only its first grade is persisted. Completion shows a calm line and a way back. The button label shows what is waiting ("Learn · 12 new · 3 due").

FR-18: Study directions setting — per account: Both (default), Term → Definition only, or Definition → Term only. Applies to Learn, Review, the Learn practice run and the card viewer; turning a direction off changes no Scheduling Record. "Learned" is per direction (AD-14). (Sprint Change 2026-11-13b)

FR-19: Daily Quests — each local day the user has two quests sized by their Bộ at the start of the day: Learn Flashcards (fully learn 1 / 2 / 3 / 4 Flashcards in Nhất / Nhị / Tam / Tứ Bộ) and Clear Review (grade at least one learned record and leave the due queue empty). XP per quest 10 / 20 / 40 / 40. A quest's checkbox unlocks only when its condition is met; the user ticks it to claim the XP, once. A quest with no work that day is skipped (no reward, no penalty). At day end each quest neither claimed nor skipped costs 2 × its XP, including done-but-unticked quests and days the app wasn't opened; settled lazily, in order, on the next visit. No penalty before cultivation started or for a restore gap. No rule reads grade values (SM-C1). (Sprint Change 2026-11-14)

FR-20: Quick search — REMOVED (Sprint Change 2026-11-14c). The number is not reused.

### NonFunctional Requirements

NFR-1: Data durability — Card, Scheduling Record, and cultivation data must survive normal operation with no silent data loss; FR-13/FR-14 are the product-level mitigation on top of infrastructure-level durability (Neon PITR).

NFR-2: Performance (review loop) — reveal/grade/advance transitions in Review Session must feel instantaneous under rapid repeated input: sub-100ms perceived latency (enforced via optimistic updates, architecture AD-7).

NFR-3: Performance (general load) — opening the app and loading the due queue outside the review loop must feel fast: 200ms budget from navigation start to due-queue paint (excluding cold serverless start), per architecture AD-13.

NFR-4: Testability — domain logic (SM-2 engine, import parsing, duplicate detection) is unit-testable in isolation from API/UI layers; the architecture must support unit (Vitest), API/integration (Playwright request fixture), and E2E (Playwright browser fixture) suites running in CI (GitHub Actions) on every push.

NFR-5: Accessibility of input — full Unicode/special-character input must work reliably across all Card fields, not just common Latin-1 accented characters (Postgres TEXT/UTF-8, no normalization/stripping).

NFR-6: Live deployment — the product ships to a live, publicly accessible deployment (Vercel), independent of Phase 2 architecture-documentation/case-study work.

FR-21: Admin user management — an admin has an Admin menu item and every normal-user feature. The user list shows email, creation date, status, realm, level and XP. A read-only user page shows the user's full data as the FR-13 export payload. The admin can export and restore (FR-13, FR-14), disable or enable, reset the password, and delete a user (retype the email to confirm). An admin cannot disable or delete themselves, and the system never has zero admins. *(Sprint Change 2026-11-14d.)*

NFR-7: Responsive navigation — every Main nav destination, including Settings and Log out, is reachable at every viewport width; below 640px a dock replaces the top bar. *(Sprint Change 2026-11-14b.)*

FR-22: Task categories and tasks — a user keeps Task Categories (name, one of the five tints, optional music) and free-form Tasks (title, Category, local day, optional start time, estimate ≥ 5 min, optional note). One day at a time, mono "actual / estimate"; open Tasks on past days are overdue, shown as "N overdue" with one manual "Move all to today"; nothing moves on its own. Marking done writes one XP event, once. A Task never references flashcard content. *(Sprint Change 2026-11-16.)* A Task can repeat (presets or Custom); each occurrence is an ordinary Task, missed ones are never overdue, and edit and delete ask for "this task" or "this and following tasks". *(Sprint Change 2026-12-28.)*

FR-23: Pomodoro plan and timer — from a Task the app builds a binding plan from `max(estimate − logged, 0)`, breaks counted inside it and the user's settings (25 / 5 / 15 / every 4 by default): focus and breaks in turn, the last one cut to what is left (90 → 25·5·25·5·25·5). The server's `startedAt` is the only clock; one running session per user; expired sessions count as complete at planned length; each completed focus session is logged and earns XP; the last session ends with "Done?". *(Sprint Change 2026-11-16.)*

FR-24: Overrun and completion — "Not yet" offers "+1 session" at most twice per Task over its life; after that the user must edit the estimate. The estimate is never changed by the app; logged minutes above it are the overrun. A restarted Task plans from its remainder. *(Sprint Change 2026-11-16.)*

FR-25: Calendar — a week time grid (day view below 640px): scheduled Tasks are blocks as long as the estimate, breaks included; timeless Tasks sit in an unscheduled tray; a Pomodoro start moves the block to the real start and an added session lengthens it; overlaps are drawn as conflicts and left alone; drag sets day and start time. *(Sprint Change 2026-11-16.)*

FR-26: Background music — Jamendo (CC, free client_id) behind one adapter; a track per Category with a per-Task override; fades in/out with each focus session, silent on breaks; title · artist · licence shown; when unreachable the timer runs and says so once. *(Sprint Change 2026-11-16.)*

NFR-8: Timer truth — the server's session start time is the only clock; a client never reports elapsed time. *(Sprint Change 2026-11-16.)*

NFR-9: External dependency isolation — Jamendo is the only outbound call; its failure degrades music only. *(Sprint Change 2026-11-16.)*

FR-27: Invitations and the bell — an Owner invites a registered account by email (unknown, own, member or already-pending emails are field errors); the invitee sees a bell with the pending count and accepts or declines; accepting creates the membership and the Member's two Scheduling Records per Card in one transaction; declining lets the Owner invite again; no expiry, no email; the bell carries Invitations only. The Share modal lists Members (Remove), pending (Cancel) and declined (Invite again). *(Sprint Change 2026-11-17.)*

FR-28: Member study — a Shared Class shows in the Member's Classes with "{Owner}'s" in the Owner's colour; browsing, viewer, Learn and Review work on the Member's own records only; no write control is shown and write routes refuse (`403`); counts and Stats are per viewer; a Member can Leave, which deletes their membership and records. *(Sprint Change 2026-11-17.)*

FR-29: Content changes and membership lifecycle — a new Card creates two records for every Learner; edits are seen by all, schedules untouched; Owner deletes remove every Learner's records and the confirmation names the member count; removing or leaving deletes only that Member's records; deleting the Owner's account deletes the Class for everyone; a cross-Class Flashcard move re-creates records for the target's Learners and drops the others, with a confirmation line. *(Sprint Change 2026-11-17.)*

NFR-10: Per-learner isolation — a Scheduling Record belongs to exactly one user; no route reads or writes another user's record. *(Sprint Change 2026-11-17.)*

*Amended by Sprint Change 2026-11-17:* FR-5 (only the Owner changes a Class; a Member's writes are `403`), FR-9 ("all Classes the user owns or is a Member of"), FR-17 (a Member's Learn grades only their records), FR-19 (quests cover every Class the user learns), FR-13/FR-14 (export = owned Classes with member emails + own records + a `sharedClasses` reference list; restore re-attaches resolvable members, ignores the list).

### Additional Requirements

- No canned starter template is specified by the architecture; Epic 1 / Story 1 scaffolds the monorepo from scratch per the Structural Seed (`apps/web`, `packages/domain`, `packages/db`, `tests/`).
- Domain isolation (AD-1): `packages/domain` has zero imports from `next`, `react`, `@prisma/client`, or any HTTP/db library; only `apps/web/app/api/**` may import it.
- Single data-access path (AD-2): Postgres reachable only through the Prisma client exported by `packages/db`; schema changes only via Prisma migrations there.
- API boundary shape (AD-3): every client–server interaction is a Next.js Route Handler under `app/api/**/route.ts`; Server Actions are not used for data mutations/queries.
- Grade-submission single write path (AD-4): only `POST /api/review/grade` and `POST /api/restore` may write `interval`/`repetitions`/`ease_factor`/`next_review_date`; grade route computes via the pure `applyGrade` domain function inside one Prisma transaction.
- Import logic lives in domain (AD-5): `parseImportBlock` and `detectDuplicates` are pure functions in `packages/domain`, called identically by paste and CSV/Excel import routes.
- Request validation boundary (AD-6): every Route Handler validates body/query with a Zod schema before calling domain/db code; validation failures return the standard error envelope.
- Optimistic client data flow (AD-7): the review screen uses TanStack Query with optimistic updates — local cache updates and advances immediately, background grade POST, rollback + error surfaced only on failure.
- Local day-boundary source of truth (AD-8): `User.timezone` (IANA string, captured at signup, not user-editable in v1) is the single source of local-day truth for due-queue filtering, quest-day attribution and cultivation settlement, via a shared `toLocalCalendarDay` domain helper.
- Single shared card-creation path (AD-9): manual creation, paste import, and CSV import all call one `createCardWithSchedulingRecords` domain function; no Route Handler constructs a `SchedulingRecord` by hand.
- Response envelope & shared export/restore schema (AD-10): every successful response is `{ data: T }` (or `{ data: T[], meta?: {...} }`); FR-13 export and FR-14 restore share one Zod schema (`backupExportSchema`) in `packages/domain`.
- Backup cadence & destructive-operation atomicity (AD-11): Neon PITR covers infrastructure durability; FR-13 export is user-initiated/on-demand only (no scheduled export job in v1); folder-delete, flashcard-delete and class-delete cascades (FR-5) and restore (FR-14) are each wrapped in one Prisma transaction (all-or-nothing).
- Cultivation ledger & lazy settlement (AD-15): ladder, quest table, condition evaluators and `settleDays` are pure functions in `packages/domain/cultivation.ts`; only the claim route and settlement write XP (`XpEvent`, cached in `User.cultivationXp`, floored at 0); `CultivationDay` snapshots each day's quests; settlement runs inside one transaction at the start of `GET /api/cultivation` and the claim route, idempotent via unique `(userId, localDay)` and `User.cultivationSettledThrough`; no cron job. The grade route is unchanged.
- Testing architecture (AD-12): Vitest for `packages/domain` unit tests (no network/DB/browser dependency); Playwright for API/integration (seeded test DB) and E2E suites; GitHub Actions runs all three on every push.
- Performance budgets (AD-13): sub-100ms grade→next-card transition; 200ms app-open→due-queue-paint; sub-5s paste/CSV import end-to-end.
- Auth convention: Better Auth session cookie required on every Route Handler except `/api/auth/**`; unauthenticated requests return 401 with the standard error envelope; 30-day sliding session window.
- Config validation: environment variables (`DATABASE_URL`, `BETTER_AUTH_SECRET`, etc.) validated against a Zod schema at process start; fail fast on missing/malformed vars.
- Error envelope convention: `{ error: { code, message, fields?, details? } }` — `fields` for single-record field errors (FR-3), `details` for batch/line-numbered errors (FR-6/FR-7, and multi-row saves in Manual mode, FR-3); never both, never a bare string.
- Observability: every write path that can silently lose data if it fails partway (import commit, grade write, export, restore, folder-delete, flashcard-delete and class-delete cascades) logs a structured single-line summary (operation, record counts, outcome).
- Stack pinning: Next.js 16.x (App Router, Turbopack, Node 20+), TypeScript 5.x, Prisma 7.8.x, Postgres via Neon (free tier), Better Auth + `@better-auth/prisma-adapter`, TanStack Query v5, Zod 3.x/4.x, Tailwind CSS v4 (tokens mapped to DESIGN.md), Vitest, Playwright, Vercel hosting, GitHub Actions CI.
- Deployment topology: Vercel production + per-branch preview deployments each paired with a Neon branch seeded from minimal fixtures (not a prod copy); CI spins up a disposable Postgres per run; local dev uses `.env.local` + `prisma migrate dev` as the only schema-change path.

### UX Design Requirements

UX-DR1: Implement the dual-theme design token set (light default / dark toggle, "Pastel Frame") exactly as specified in DESIGN.md — colors including the frame and five tint pairs, typography scale (Plus Jakarta Sans), spacing scale, corner radii, elevation levels, motion durations/easings — as CSS variables mapped for Tailwind v4. *(Sprint Change 2026-11-14b.)*

UX-DR2: Build the Review card component: large soft-rounded (`rounded.lg`) surface, center-aligned, fixed bounds that never resize between prompt and revealed states, Quizlet-style 3D Y-axis flip (520ms, ease-out) on click/tap/Space, flipping either way; shared by Review, Learn and the Card viewer; no icon row in v1 (Sprint Change 2026-11-13).

UX-DR3: Build the Grade buttons component (Review and Learn): Again / Hard / Good / Easy, visible after the first flip and staying while the card is flipped back, until the entry is graded, each labeled with its keyboard shortcut; four equal-size pastel pills (rose, butter, mint, sky), text in `text`, never the accent. The colour order can read as a severity scale; the owner accepted that. *(Sprint Change 2026-11-14b.)*

UX-DR4: Build the app bar (replaces the sidebar): a dark frame top bar with the brand at the left, four flat icon+label nav items centred (Review, Classes, Cultivation, Settings — Cultivation replaced Stats, Sprint Change 2026-11-14), the current item a raised pill, labels shown from 1024px and icon-only below, and the Realm badge at the right; hidden during review focus mode and below 640px, where the dock (UX-DR20) replaces it. There is no Import item — import lives inside a Flashcard's "Add cards" (UX-DR9). *(Sprint Change 2026-11-14b.)*

UX-DR5: Build the Class / Folder / Flashcard tile component: tiles in a 1, 2 or 3 column grid under section headers preceded by the small accent-colored dot section-bullet, tinted with the Class's colour (UX-DR22), darker border on hover and focus, trailing "..." overflow menu for rename/delete (Class tiles: Colour as well; Flashcard tiles: Rename, Move to…, Delete). *(Sprint Change 2026-11-14b.)*

UX-DR6: Build the Progress counter (mono-font "X / Y") and the Realm badge at the right end of the app bar — the realm avatar (UX-DR23) inside a 44px XP ring, realm · stage and mono "40 / 100 XP" — both visible outside active review only (per FR-11/FR-12). The 4px XP bar remains on the Empty due-queue state and the Cultivation page. *(Sprint Change 2026-11-14b.)*

UX-DR7: Build the Modal component for: folder-delete confirmation (two explicit buttons — "Move flashcards to Unsorted" primary / "Delete flashcards too" secondary-danger, no checkbox); flashcard-delete confirmation (names the Flashcard and its Card count); move-flashcard modal (Folder picker across Classes); class-delete confirmation ("Move folders to…" with a target-Class picker as primary, "Delete class and everything in it" secondary-danger that only enables after typing the Class name; when no other Class exists only the delete option is shown); and restore-from-backup confirmation (consequence statement + Confirm/Cancel, no type-to-confirm).

UX-DR8: Build the Empty due-queue state: centered, prominent realm · stage with XP bar and "Today's quests 1 / 2" linking to Cultivation, calm line, then up to 3 Flashcards with Unlearned Cards ("Weather idioms · 12 new", linking to their page) or, when none exist, a primary "+ Add card" button (opens Manual mode in the last-used Flashcard, with a Flashcard picker to change it) — never a bare "nothing to do" message.

UX-DR17: Build the Card viewer on Flashcard detail (Sprint Change 2026-11-13, FR-16): one review card over all of the Flashcard's Cards, Term side first; outline circular ← / → buttons around a mono "X / N" counter (neutral, never the accent; disabled arrow at 0.4 opacity); the primary "Learn" button directly below, labelled with what is waiting ("Learn · 12 new · 3 due", FR-17); "Add cards" secondary while the viewer is shown.

UX-DR18: Build the Study directions control on Settings (Sprint Change 2026-11-13b, FR-18): the reused `components.mode-switcher` pill with three options, saved on change with a quiet "Saved" status and inline error rollback; stacks vertically below 640px; a radio group operable with arrow keys.

UX-DR19: Build the Cultivation page (Sprint Change 2026-11-14, FR-12/FR-15/FR-19), replacing Stats in the main nav: realm card with XP bar; Daily quest list (two Quest rows with locked, done-not-ticked, skipped and claimed states; tick claims at once with inline rollback on failure); quiet missed-quests notice (warning left border) and breakthrough notice, no modal or confetti; then the FR-15 stats.

UX-DR9: Build the "Add cards" panel opened from inside a Flashcard, with two modes in a pill switcher: **Manual** (Quizlet-style editor — numbered term/definition rows, optional fields expandable per row, "+ Add row", Tab moves to the next field and Enter on the last field adds a row, one Save creates all valid rows) and **Import** (Paste / Upload-file sub-tabs; Paste → delimiter + "Preview", Upload → column mapping). Import always ends in the **import review editor**: the same row editor as Manual, prefilled with the parsed rows, each labelled with its source line number, with inline errors on malformed rows, a "Already in {Flashcard} — will be skipped" flag on duplicates (cleared when the Term is edited), and a remove (×) button per row; a summary strip above the rows reads "30 rows · 2 need fixing · 1 duplicate". Save commits, then a results view shows exactly 3 groups (Created / Duplicates skipped / Errors, each error with line number + reason). The target Flashcard is fixed to the Flashcard the panel was opened from and shown in the panel header. There is no standalone Import page or nav item.

UX-DR10: Implement responsive breakpoints (mobile <640px, tablet 640–1024px, desktop >1024px): the app bar becomes the dock (UX-DR20) and the frame rim goes away below 640px; tiles use 1, 2, 3 columns; the grade-button row wraps below 640px; review session stays single-column/centered (card capped at 640px) at all sizes. *(Sprint Change 2026-11-14b.)*

UX-DR11: Implement full keyboard interaction for the Review and Learn loop: Space flips either way, 1–4 or J/K/L/; grade once the answer has been shown; in the Card viewer, Space flips and ← / → move between Cards; no mouse dependency anywhere in the loop, with sub-100ms perceived transition latency.

UX-DR12: Implement mobile touch interactions for review: tap-to-flip plus 4-directional swipe mapped to the four grades, additive to (not replacing) the grade buttons' own tap targets.

UX-DR13: Verify WCAG AA contrast in both themes before ship against the measured ratios recorded in DESIGN.md ("Pastel Frame", measured 2026-11-14: all text pairs pass; input borders, tile edges and the XP ring track are under the 3:1 non-text ratio, tracked by Story 6.6); any token added later must be checked against `card`, `bg` and the tints in both themes. *(Sprint Change 2026-11-14b.)*

UX-DR14: Implement a visible focus-ring/`:focus-visible` state on every interactive element sufficient for full keyboard navigation of the entire app (not just the review loop), with tab order following reading order on every surface.

UX-DR15: Apply the microcopy voice/tone rules from EXPERIENCE.md across all surfaces (direct, imperative, no cheerleading/emoji/mascot voice) — e.g. import results, empty states, restore warnings.

UX-DR16: Implement the light/dark theme toggle (light is default) reachable from Settings, applying the full token set from UX-DR1 consistently across every surface. *(Sprint Change 2026-11-14b.)*

UX-DR20: Build the mobile dock (Sprint Change 2026-11-14b, NFR-7): below 640px a floating pill at the bottom on the frame colour with Review, Classes, Cultivation and Settings as round icon buttons, the current destination raised, clear of the device's bottom safe area, hidden in focus mode; the Realm badge is not shown on mobile.

UX-DR21: REMOVED (Sprint Change 2026-11-14c) with FR-20.

UX-DR22: Build Class colour (Sprint Change 2026-11-14b, FR-5): five swatches in the Class create and rename modals and a Colour item in the Class "..." menu; the tint carries to the Class's Folder and Flashcard tiles; colour is never the only cue.

UX-DR23: Build the realm avatar (Sprint Change 2026-11-14b, FR-12): one cultivator illustration per realm (19), more striking at higher realms, decorative only, shown inside the Realm badge ring; the realm and stage are always also written out.

UX-DR24: Build the Realm Ladder on the Cultivation page (change request 2026-11-14): a row of all 19 realms in order, each an avatar (UX-DR23) over its Vietnamese name; the current realm highlighted with a "Current" label and scrolled into view, passed realms reached, realms ahead dimmed; horizontal scroll below 640px; highlight never colour alone.

UX-DR25: Build the Planner shell (Sprint Change 2026-11-16): a fifth nav item **Planner** (sixth for an admin) in the app bar and dock, landing on `/planner`; a `components.mode-switcher` with Tasks (default) / Calendar / Pomodoro, the segment in the URL; the Planner never enters focus mode.

UX-DR26: Build the Tasks segment: day header with ← / → and a date field; Task rows (Category chip, title, optional time, mono "actual / estimate" in `warning` when over, done checkbox, "…" menu Edit / Start pomodoro / Delete; done rows muted and last); the Overdue strip ("N overdue" + "Move all to today"); the Categories modal (name, tint radio reusing the Class-colour picker, Music field from Epic 11, delete asks move-or-delete); empty state "Nothing planned for {day}." + "+ Add task".

UX-DR27: Build the Pomodoro segment: the Plan strip (one pill per session — focus in the Task's tint, break neutral, current ink-bordered, done ticked, overrun "+"); the Countdown in mono at display size derived from the server's `startedAt` and re-synced on visibility change; Start / Stop; breaks start only on Start; the inline Done card ("Done?" → Done / Not yet → "+1 session (n of 2 left)" or "Edit the estimate to continue."); Space starts/stops, Esc closes the card.

UX-DR28: Build the Calendar segment: 7-day time grid (single day below 640px) with hour labels, a now-line, Calendar blocks in the Category tint sized by `blockMinutes`, muted when done, `error`-bordered with a "Conflict" caption when overlapping (side by side, never resolved), a progress fill while a session runs; the Unscheduled tray of chips above each day column.

UX-DR29: Implement drag and keyboard rescheduling on the Calendar: drag a block to a time/day (15-minute snap) or to/from the tray, optimistic with rollback; keyboard: select a block, arrows move 15 min / one day, Enter commits, Esc cancels.

UX-DR30: Build the Music player below the countdown: title · artist · licence link, pause, volume (remembered); fades in/out with the focus session, silent on breaks; one quiet line "Music unavailable — the timer continues." when the source fails; nothing else (no artwork, no playlist).

UX-DR31: Build the Share modal (Sprint Change 2026-11-17) from an owned Class's "…" menu: an email field with "Invite" and field-level errors (no account, your own email, already a member, already invited); three lists — Members (Remove → confirm "Remove {email}? Their progress in {Class} will be deleted."), Pending (Cancel), Declined (muted, Invite again).

UX-DR32: Build the Bell and Invitations panel: a round icon button at the app bar's right before the Realm badge (≥ 640px) and at the top-right of the content panel below 640px (decision B1), with a mono count chip when > 0; hidden in focus mode; opens an anchored popover listing pending Invitations as "{Owner} invited you to {Class} ({N} cards)" with Accept (primary, navigates to the Class) and Decline (quiet); empty "No invitations."; keys: Enter/Space open, arrows move, Enter accepts, Delete declines, Esc closes. Invitations only — never a general feed.

UX-DR33: Build the Shared Class presentation: the tile in the Owner's tint with "{Owner}'s" in caption / text-secondary under the name and a "…" menu holding only Leave (confirm "Leave {Class}? Your progress in it will be deleted."); on Class, Folder and Flashcard detail the write controls are not rendered (no disabled ghosts) and the header shows "{Owner}'s class" beside the breadcrumb; Learn, the viewer and counts work per viewer.

UX-DR34: Add the member-count line to the existing Class, Folder, Flashcard and Card delete confirmations and to the cross-Class Flashcard move modal — "{N} members are studying this." / "…will lose it." — only when N > 0; no extra step.

### FR Coverage Map

FR-1: Epic 1 - User account creation and login/logout
FR-2: Epic 1 - Session persistence across browser sessions (30-day sliding window)
FR-3: Epic 2 - Create and edit a Card (5 fields, Unicode-safe)
FR-4: Epic 2 - Delete a Card (cascades both Scheduling Records)
FR-5: Epic 2 - Class, Folder & Flashcard CRUD (Class → Folder → Flashcard → Card, per-Class Unsorted), flashcard moves, folder-delete, flashcard-delete and class-delete choices
FR-6: Epic 3 - Paste import (Import mode of a Flashcard's Add cards) → import review editor → Save, with per-line error/duplicate reporting
FR-7: Epic 3 - CSV/Excel import with column mapping → import review editor → Save, with per-row error/duplicate reporting
FR-8: Epic 4 - Classical SM-2 scheduling engine, per Recall Direction
FR-9: Epic 4 - Due-queue review session (keyboard-first, ordered, dual-direction entries)
FR-10: Removed (Sprint Change 2026-11-13)
FR-11: Epic 4 - Focus mode (chrome hidden during review)
FR-12: Epic 5 - Cultivation progression (realm ladder, XP ledger)
FR-13: Epic 5 - Data export/backup to JSON
FR-14: Epic 5 - Restore from backup JSON
FR-15: Epic 5 - Cultivation & stats page (realm, XP history, totals, retention curve)
FR-16: Epic 4 - Flashcard card viewer (flip, ← →, non-graded)
FR-17: Epic 4 - Learn session (graded introduction of Unlearned Cards per Flashcard)
FR-18: Epic 4 - Study directions setting (per-direction learned model)
FR-19: Epic 5 - Daily Quests (claim, skip, double penalty, settlement)
FR-20: removed (Sprint Change 2026-11-14c)
FR-21: Epic 7 - Administration (role, user list and levels, read-only user view, disable, reset password, delete)
FR-22: Epic 8 - Planner: task categories, tasks per day, overdue + move to today, task-done XP (Sprint Change 2026-11-16), repeating tasks (Sprint Change 2026-12-28)
FR-23: Epic 9 - Planner: pomodoro plan engine, server-truth sessions, pomodoro screen, focus-session XP
FR-24: Epic 9 - Planner: bounded overrun ("+1 session" ×2) and completion
FR-25: Epic 10 - Planner: week grid, unscheduled tray, drag to reschedule, live blocks
FR-26: Epic 11 - Planner: Jamendo adapter, track per category/task, player
FR-12 amendment (passive Planner XP): Epics 8 and 9 · FR-13/FR-14 planner section: Story 9.4
FR-27: Epic 12 - Shared Classes: invitations, Share modal, bell (Story 12.3) (Sprint Change 2026-11-17)
FR-28: Epic 12 - Shared Classes: member experience (Story 12.4)
FR-29: Epic 12 - Shared Classes: per-learner records, guards, fan-out, cascades (Stories 12.1, 12.2); export/restore/admin (Story 12.5)

## Epic List

### Epic 1: Foundation, Auth & Live Deployment
A user can create an account, log in and out, and reach a live, publicly deployed instance of Training Sanctum with its four-item app shell in place. This epic also lays the engineering foundation everything after it depends on: the domain/API/db layering from the Structural Seed, CI running all three test suites, and the deployed Vercel+Neon environment.
**FRs covered:** FR-1, FR-2
**Implementation notes:** Monorepo scaffold (`apps/web`, `packages/domain`, `packages/db`, `tests/`) per the Architecture Structural Seed — no starter template exists, this is built from scratch; Better Auth + Prisma + `User.timezone` capture at signup (AD-8 prerequisite); Zod env-var validation at process start; Vitest/Playwright wiring and GitHub Actions CI (AD-12, NFR-4); Vercel production + preview deployments with Neon branching (NFR-6, AD-11 infra durability); dark/light design-token scaffolding (UX-DR1, UX-DR16) and the Sidebar nav shell (UX-DR4, minus review-specific hide logic which lands in Epic 4); standard response envelope and error envelope conventions (AD-10, Consistency Conventions) established here for all later Route Handlers to follow.

### Epic 2: Class, Folder, Flashcard & Card Management
A user can organize study material as Class → Folder → Flashcard → Card: create, rename, and delete Classes, Folders (each Class with its built-in "Unsorted" Folder) and Flashcards (named sets), add Cards inside a Flashcard through the Manual mode of "Add cards", edit and delete Cards, and move Flashcards between Folders — with safe, explicit choices of what happens to contents when a Folder, Flashcard or Class is deleted.
**FRs covered:** FR-3, FR-4, FR-5
**Implementation notes:** Establishes the shared `createCardWithSchedulingRecords` domain function (AD-9) that Epic 3's import also calls; field-level validation via Zod (AD-6) and the `fields` error-envelope shape; folder-delete, flashcard-delete and class-delete cascades each wrapped in one Prisma transaction (AD-11); Class created together with its Unsorted Folder in one transaction; Story 2.7 (Flashcard level and schema change) is a prerequisite and Stories 2.3-2.6 are rework of already-built code; List/folder/flashcard row component (UX-DR5), folder-delete, flashcard-delete and class-delete modals (UX-DR7), and the "Add cards" panel shell with its Manual mode (UX-DR9, Import mode lands in Epic 3); Unicode-safe text fields (NFR-5).

### Epic 3: Bulk Import
A user can paste line-delimited term/definition pairs or upload a CSV/Excel file, review and fix the parsed rows in the same editor as manual entry, and save them as Cards in one pass, with duplicates and malformed rows clearly flagged and reported without losing the valid rows in the same batch.
**FRs covered:** FR-6, FR-7
**Implementation notes:** `parseImportBlock` and `detectDuplicates` as shared pure domain functions used identically by both import paths (AD-5); read-only `POST /api/import/parse` feeding the import review editor, committed through Epic 2's `POST /api/cards/batch` (shared with Manual mode, duplicates re-checked at commit) and `createCardWithSchedulingRecords` (AD-9) rather than constructing Cards independently; column-mapping step for files only; Import mode of the Flashcard's "Add cards" panel with Paste/Upload sub-tabs, the import review editor and the 3-group results view (UX-DR9), always targeting the Flashcard it was opened from; `details` (line-numbered) error-envelope shape; sub-5-second import system-time budget (AD-13).

### Epic 4: Spaced Repetition Review Engine
A user can run a daily, keyboard-first review session: due cards are presented one at a time per direction, graded with a single keystroke, and correctly rescheduled per the classical SM-2 algorithm — with distraction-free focus mode in place. New Cards are introduced deliberately through a Flashcard's card viewer and Learn session; Review only brings back Cards already learned. The user chooses which Recall Directions they study (both by default); "learned" is tracked per direction, so a graded direction joins Review without waiting for the other.
**FRs covered:** FR-8, FR-9, FR-11, FR-16, FR-17
**Implementation notes:** `packages/domain/sm2.ts` as a pure, framework-free engine unit-tested against the PRD addendum's worked fixtures (NFR-4, SM-3); the grade write path is the single `POST /api/review/grade` route calling `applyGrade` inside one Prisma transaction (AD-4); TanStack Query optimistic updates for sub-100ms perceived transitions (AD-7, NFR-2); `toLocalCalendarDay` domain helper introduced here for due-queue filtering (AD-8) and reused by Epic 5's quest-day attribution and settlement; 200ms app-open-to-due-queue budget (AD-13, NFR-3); Review card flip, Grade buttons, review-mode sidebar hiding, full keyboard interaction, mobile tap/swipe, and the Empty due-queue state (UX-DR2, UX-DR3, UX-DR4, UX-DR6 progress counter, UX-DR8, UX-DR11, UX-DR12); Card viewer and Learn entry on Flashcard detail (UX-DR17); `first_graded_at` marker and the shared learned/unlearned predicate (AD-14).

### Epic 5: Cultivation Progress & Data Safety
A user advances through a tu-tiên cultivation ladder (Ngưng Khí → Đạp Thiên Cảnh) by claiming two daily quests — Learn Flashcards (1–4 by Bộ) and Clear Review — that they tick off themselves once the work is done; unclaimed quests cost double XP and can demote them. They see their realm, quests and basic stats (including the SM-2 retention curve) outside review, and can trust the product with months of history — exporting it on demand and restoring it, with destructive operations always confirmed and atomic.
**FRs covered:** FR-12, FR-13, FR-14, FR-15, FR-19
**Implementation notes:** Quest-day attribution and settlement reuse Epic 4's `toLocalCalendarDay` helper so due-dates and quest days share one clock (AD-8); XP ledger, quest snapshots and lazy settlement per AD-15 (`packages/domain/cultivation.ts`, no cron, grade route unchanged); FR-13/FR-14 share one `backupExportSchema` (AD-10) with a `cultivation` section, and restore runs inside one Prisma transaction (AD-11) and marks days through yesterday settled; restore-confirmation modal (UX-DR7), Realm badge (UX-DR6), Empty due-queue realm (UX-DR8) and the Cultivation page (UX-DR19); the Cultivation page surfaces the retention curve per Recall Direction (SM-4). Build order: 5.1 → 5.6 → 5.7 → 5.4 → 5.2 → 5.3 → 5.5 (Sprint Change 2026-11-14). As the final epic, this is also the natural point for a closing pass on cross-cutting UX items that touch every surface built so far: WCAG AA contrast verification in both themes (UX-DR13, with particular attention to the flagged light-mode combination), full keyboard focus-visible states app-wide (UX-DR14), and a microcopy/voice consistency check (UX-DR15).

### Epic 6: Pastel Frame & Navigation
A user gets the refreshed look (dark frame, top bar, pastel tiles, realm avatar), can reach every destination on a phone through a dock, and can give each Class its own colour. Stories 6.1 and 6.2 record work already built.
**FRs covered:** the Class colour part of FR-5 (FR-20 removed, Sprint Change 2026-11-14c)
**Implementation notes:** Tokens live in `apps/web/app/globals.css` and `DESIGN.md`. Class colour is the only schema change (one additive migration, deployed to Neon with the code) and must land before the backup stories so the backup schema is written once.

### Epic 7: Administration
An admin (seeded from `ADMIN_EMAILS`, who also uses every normal feature) sees every user with their realm, level and XP, opens a read-only view of a user's data, exports and restores it (Stories 5.2 and 5.3), and can disable, reset the password of, or delete a user. *Added by Sprint Change 2026-11-14d.*
**FRs covered:** FR-21 (and the admin-only access of FR-13, FR-14)
**Implementation notes:** One additive migration (`User.role`, disabled flag) deployed to Neon with the code (every page returns 500 otherwise). One `requireAdmin()` guard for every `/api/admin/**` route (AD-16).

### Epic 8: Planner — Tasks & Categories
A user reaches a **Planner** item in the nav and, on its Tasks segment, keeps free-form tasks per day with a category, an estimate and an optional start time; sees overdue tasks and moves them to today in one action; earns XP for marking a task done. *Added by Sprint Change 2026-11-16 (forge: `_bmad-output/forge/planner-module-todo-pomodoro-calendar/forged-idea.md`).*
**FRs covered:** FR-22, FR-12 (task-done XP); FR-13/FR-14 planner section via Story 9.4
**Implementation notes:** one additive migration (`TaskCategory`, `Task`, `XpEvent.questKind` nullable + `FOCUS_SESSION` / `TASK_DONE` reasons) deployed to Neon with the code. Planner shell with segment switcher (UX-DR25); Calendar and Pomodoro segments are placeholders until Epics 9–10. All writes under `app/api/planner/**` (AD-17). Nav e2e tests updated for five items. Story 8.5 (Sprint Change 2026-12-28) adds a second additive migration (`TaskSeries`, `Task.seriesId`, `Task.seriesDay`; AD-20).

### Epic 9: Planner — Pomodoro
A user starts a Pomodoro from a task; the app builds a binding plan from the remaining estimate, runs it on a server-truth timer, asks "Done?" at the end, allows at most two extra sessions per task, logs every focus session and awards XP for each. *Added by Sprint Change 2026-11-16.*
**FRs covered:** FR-23, FR-24, FR-12 (focus-session XP), FR-13/FR-14 (planner section)
**Implementation notes:** `packages/domain/pomodoro.ts` pure and unit-tested; `PomodoroSession` + `User.pomodoroSettings` migration with the partial unique index for one running session; expired sessions closed server-side (AD-17). Story 9.4 extends `backupExportSchema` with `planner` (AD-10) — the only touch on Stories 5.2/5.3/7.3.

### Epic 10: Planner — Calendar
A user sees the week as a time grid where each scheduled task is a block as long as its whole plan, drags tasks between times and days, and watches a block move to the real start when its Pomodoro begins. *Added by Sprint Change 2026-11-16.*
**FRs covered:** FR-25
**Implementation notes:** no new tables; reads `Task` and `PomodoroSession`, block length from `blockMinutes` (AD-17). Conflicts drawn, never resolved. The `error`-on-tint conflict border is a non-text contrast to measure and record (UX-DR13).

### Epic 11: Planner — Music
A user picks a Jamendo track per category (or per task), or changes it from the Pomodoro screen; it fades in with each focus session, out at its end, stays silent in breaks, and shows its attribution. *Added by Sprint Change 2026-11-16; amended 2026-11-18.*
**FRs covered:** FR-26
**Implementation notes:** `MusicSource` adapter with one implementation (AD-18); `JAMENDO_CLIENT_ID` joins the Config schema in Story 11.1; `<audio>` playback; `musicTrack` JSON columns (additive migration). **Story 11.1 starts by verifying Jamendo's terms and catalogue and stops if either fails** — the forge's open crack.

### Epic 12: Shared Classes
An Owner invites registered users into a Class by email; the invitee accepts from a bell; from then on the Member studies the Class with their own schedule while the Owner alone edits it. *Added by Sprint Change 2026-11-17. Built **before** Epic 8.*
**FRs covered:** FR-27, FR-28, FR-29; FR-5 / FR-9 / FR-17 / FR-19 / FR-13 / FR-14 amendments
**Implementation notes:** one migration adds `SchedulingRecord.userId` (backfilled from `Card.userId`), swaps the unique index to `(userId, cardId, direction)`, and adds `ClassMember` and `ClassInvitation` — dry-run on a Neon branch with row counts first (AD-19). `requireClassOwner` / `requireClassAccess` on every class-scoped route; `createCardWithSchedulingRecords` fans out to all learners (AD-9); AD-14 predicates take `userId`. Story 9.4 (Planner export) later builds on the schema this epic leaves.

*Build order from Sprint Change 2026-11-16, amended by Sprint Change 2026-11-17 (Epic 12 first): 12.1 → 12.2 → 12.3 → 12.4 → 12.5 → 8.1 → 8.2 → 8.3 → 8.4 → 9.1 → 9.2 → 9.3 → 9.4 → 10.1 → 10.2 → 10.3 → 11.1 → 11.2 → 11.3 → 5.5. Story 5.5 closes the whole product.*

## Epic 1: Foundation, Auth & Live Deployment

A user can create an account, log in/out, and reach a live, publicly deployed instance of Training Sanctum with its four-item app shell in place. This epic also lays the engineering foundation everything after it depends on.

### Story 1.1: Live, Deployed Application Skeleton

As the builder,
I want the monorepo scaffolded and deployed to a live public URL with CI running,
So that every subsequent feature ships into a working, continuously-verified pipeline instead of local-only code.

**Acceptance Criteria:**

**Given** a fresh repo
**When** the Structural Seed is scaffolded (`apps/web`, `packages/domain`, `packages/db`, `tests/`)
**Then** the Next.js app runs locally and Prisma connects to a Neon dev branch

**Given** required env vars are missing or malformed
**When** the app starts
**Then** it fails fast with a clear error (Zod env validation) rather than failing deep inside a request

**Given** code is pushed to a branch or opened as a PR
**When** GitHub Actions runs
**Then** the Vitest (domain) and Playwright (api/e2e scaffold) suites execute as part of CI

**Given** the app is deployed
**When** a user visits the production Vercel URL
**Then** a minimal live page loads successfully (NFR-6, PRD SM-5)
**And** a PR triggers a Vercel preview deployment paired with its own Neon branch, reachable at its own URL

### Story 1.2: User Registration

As a user,
I want to create an account with email and password,
So that my data is scoped to me from the start.

**Acceptance Criteria:**

**Given** no account exists for an email
**When** I submit a valid email + password
**Then** a `User` record is created (password hashed), `user_id` scoping is established, and `User.timezone` is captured from the browser at signup

**Given** the email is already registered
**When** I submit it again
**Then** I get a field-level error (standard error envelope), not a silent overwrite

**Given** an invalid email format or a missing password
**When** I submit
**Then** I get a field-level validation error per the Zod request-validation boundary
**And** a successful registration logs me in immediately (session established), no separate login step required

### Story 1.3: User Login & Logout

As a user,
I want to log in and out with my credentials,
So that I control access to my account.

**Acceptance Criteria:**

**Given** a registered account
**When** I submit valid credentials
**Then** a session is established and I land in the app

**Given** invalid credentials
**When** I attempt login
**Then** I get a generic error (no user enumeration) via the standard error envelope

**Given** a logged-in session
**When** I log out
**Then** the session cookie is invalidated and subsequent requests return `401`
**And** an unauthenticated request to any card/flashcard/folder/review/stats endpoint is rejected with `401` and the standard error envelope

### Story 1.4: Session Persistence

As a user,
I want to stay logged in across browser sessions,
So that I don't have to re-authenticate every time I study.

**Acceptance Criteria:**

**Given** a logged-in user
**When** they close and reopen the browser within the session lifetime
**Then** they remain authenticated without re-login

**Given** continued activity
**When** requests are made
**Then** the 30-day sliding session window is refreshed

**Given** the session has been inactive for 30+ days
**When** the user returns
**Then** they must log in again
**And** the same account logged in from two different browsers/devices keeps both sessions valid independently (no forced single-session logout)

### Story 1.5: Authenticated App Shell & Theme Toggle

As a user,
I want a consistent app shell with a working theme toggle once I'm logged in,
So that the product already feels like itself before individual features exist.

**Acceptance Criteria:**

**Given** a logged-in user
**When** they land in the app
**Then** they see the four-item sidebar nav (Review, Classes, Stats, Settings) styled per `DESIGN.md` tokens, each linking to a placeholder page

**Given** the theme toggle
**When** switched
**Then** the UI swaps between light (default) and dark theme using the full token set, and the preference persists across reloads

*Amended by Sprint Change 2026-11-14b: the sidebar is now the top app bar inside a dark frame (UX-DR4), the theme default is light, and the nav's fourth item has been Cultivation since 2026-11-14. Behavior and routes are unchanged.*

**Given** an unauthenticated visitor
**When** they try to reach any shell route directly
**Then** they're redirected to login
**And** on mobile (<640px) the sidebar is hidden per the responsive breakpoint rule

## Epic 2: Class, Folder, Flashcard & Card Management

A user can organize study material as Class → Folder → Flashcard → Card: create, rename, and delete Classes, Folders (each Class with its built-in "Unsorted" Folder) and Flashcards (named sets), add Cards inside a Flashcard through the Manual mode of "Add cards", edit and delete Cards, and move Flashcards between Folders — with safe, explicit choices of what happens to contents when a Folder, Flashcard or Class is deleted.

### Story 2.1: Class CRUD

As a user,
I want to create, rename, and delete Classes,
So that I can separate my study material by course or goal.

**Acceptance Criteria:**

**Given** I have no Classes yet
**When** I open Classes
**Then** I see an empty state with a primary "Create class" button

**Given** I create a Class with a name
**When** I save
**Then** it appears in my Class list immediately, already containing one "Unsorted" Folder, both created in one transaction

*Amended by Sprint Change 2026-11-14b: Classes also carry a colour (Story 6.4); the Class list is a grid of tiles (UX-DR5).*

**Given** an existing Class
**When** I rename it
**Then** the new name is reflected everywhere it's referenced

**Given** a Class that has Folders and another Class exists
**When** I delete it
**Then** I'm prompted to choose "Move folders to…" (default, with a target-Class picker) or "Delete class and everything in it"
**And** on move, its Unsorted Flashcards merge into the target Class's Unsorted Folder (a Flashcard name already used there gets a " (2)" suffix), its other Folders move with their Flashcards and Cards, and a Folder name already used in the target gets a " (2)" suffix

**Given** "Delete class and everything in it" is chosen
**When** I confirm
**Then** the delete button only enables after I type the Class name, and the Class, its Folders, Flashcards, Cards and their Scheduling Records are removed
**And** both options complete atomically — no partial moves or partial deletes
**And** when no other Class exists, only the delete option is offered

### Story 2.2: Folder CRUD inside a Class

> **Rework (Sprint Change 2026-11-10):** this story was already built; its delete cascade and counts change after Story 2.7 (Folders now contain Flashcards, not Cards).

As a user,
I want to create, rename, and delete Folders inside a Class,
So that I can organize a Class's cards by topic or source.

**Acceptance Criteria:**

**Given** I open a Class
**When** I look at its Folders
**Then** I see its "Unsorted" Folder plus any Folders I created, each with its Flashcard count and Card count

**Given** I create a Folder with a name inside a Class
**When** I save
**Then** it appears in that Class's Folder list immediately

**Given** a custom Folder
**When** I rename it
**Then** the new name is reflected everywhere it's referenced

**Given** the Unsorted Folder
**When** I open its "..." menu
**Then** rename and delete are not available

**Given** a custom Folder containing Flashcards
**When** I delete it
**Then** I'm prompted to choose "Move flashcards to Unsorted" (default, the same Class's Unsorted) or "Delete flashcards too" (which also deletes their Cards), and the chosen action completes atomically with no orphaned or silently-deleted Flashcards or Cards
**And** Folders cannot be created inside other Folders

### Story 2.3: Add Cards — Manual Mode

> **Rework (Sprint Change 2026-11-10):** already built against Folders; re-pointed to Flashcards after Story 2.7. `POST /api/cards/batch` takes `flashcardId`.
> *Sprint Change 2026-11-17 (Story 12.2): records are created for every learner of the Class (AD-9); a Member's call is `403`.*

As a user,
I want to add cards inside a Flashcard by typing them Quizlet-style,
So that I can capture new words quickly without leaving the Flashcard I'm working in.

**Acceptance Criteria:**

**Given** I'm inside a Flashcard
**When** I choose "Add cards"
**Then** a panel opens in Manual mode with the target Flashcard shown in its header, and a mode switcher offering Manual and Import

**Given** the Manual editor
**When** I fill Term + Definition in one or more numbered rows and press Save
**Then** one Card is created per filled row in that Flashcard, each with two Scheduling Records at SM-2 defaults (`ease_factor=2.5`, `repetitions=0`, `next_review_date`=start of today), via `createCardWithSchedulingRecords` (AD-9)

**Given** a row with Term or Definition empty
**When** I save
**Then** that row shows a field-level error and is not created, while the valid rows are still created

**Given** the Manual editor
**When** I press Tab
**Then** focus moves to the next field, and Enter in the last field of the last row adds a new row
**And** each row can expand to show Example Sentence, Context/Collocation and Part of Speech, which can be left blank

**Given** I enter special characters (IPA symbols, accented characters, non-Latin scripts) in any field
**When** I save
**Then** they're accepted and rendered correctly

**Given** the Empty due-queue state's "+ Add card"
**When** I use it
**Then** Manual mode opens for the last-used Flashcard, with a Flashcard picker to change the target

### Story 2.4: Edit a Card

> **Rework (Sprint Change 2026-11-10):** already built on the Folder page; moves to the Flashcard page (Edit action on a Card row inside a Flashcard).

As a user,
I want to edit an existing Card's fields,
So that I can fix or refine an entry without recreating it.

**Acceptance Criteria:**

**Given** an existing Card
**When** I change any field and save
**Then** the changes are reflected immediately

**Given** I clear Term or Definition
**When** I submit
**Then** I get a field-level validation error and the previous values are retained
**And** editing a Card never alters its Scheduling Records

### Story 2.5: Delete a Card

> **Rework (Sprint Change 2026-11-10):** already built on the Folder page; moves to the Flashcard page (Delete action on a Card row inside a Flashcard).

As a user,
I want to delete a Card,
So that stale or duplicate entries don't clutter my study set.

**Acceptance Criteria:**

**Given** an existing Card
**When** I delete it
**Then** both its Scheduling Records are removed and it disappears from any due queue immediately

### Story 2.6: Move & Browse Flashcards

> **Rework (Sprint Change 2026-11-10):** the committed "Move Card between Folders" code is replaced by Move Flashcard; the Card row has Edit and Delete only (no Move).

As a user,
I want to browse Classes, Folders and Flashcards and move Flashcards between Folders,
So that I can find and reorganize related vocabulary.

**Acceptance Criteria:**

**Given** an existing Flashcard
**When** I choose "Move to…" and pick another Folder (in the same or another Class)
**Then** it leaves the old Folder's list and appears in the new one with all its Cards (always exactly one Folder); a name clash in the target Folder gets a number added (" (2)", " (3)"), as in the delete cascades

**Given** a Folder
**When** I open it
**Then** I see its Flashcards as rows, with a breadcrumb "Classes / {Class} / {Folder}"

**Given** a Flashcard
**When** I open it
**Then** I see its Cards as rows, with a breadcrumb "Classes / {Class} / {Folder} / {Flashcard}"

**Given** the Classes view
**When** I look
**Then** I see every Class with its Folder, Flashcard and Card counts
**And** the hierarchy stays fixed at Class → Folder → Flashcard → Card — there is no way to nest a Folder in a Folder or a Class in a Class

### Story 2.7: Flashcard CRUD inside a Folder

> **Prerequisite for the reworked Stories 2.3-2.6; implement first.** Added by Sprint Change 2026-11-10 (hierarchy becomes Class → Folder → Flashcard → Card). Includes the schema change (new `Flashcard` model, `Card.folderId` → `Card.flashcardId`) and a reset of existing test data (no data migration; the reset against the Neon database needs explicit confirmation before it runs).

As a user,
I want to create, rename, and delete Flashcards (named sets of Cards) inside a Folder,
So that I can group related Cards into sets within a topic.

**Acceptance Criteria:**

**Given** the data model
**When** this story is complete
**Then** a `Flashcard` level exists between Folder and Card: every Card is in exactly one Flashcard, every Flashcard in exactly one Folder, and a Flashcard has only a name

**Given** I open a Folder
**When** I look at it
**Then** I see its Flashcards as rows, each with its Card count, under a breadcrumb "Classes / {Class} / {Folder}"

**Given** I create a Flashcard with a name inside a Folder
**When** I save
**Then** it appears in that Folder's list immediately

**Given** a Flashcard name already used in that Folder (compared case-insensitively)
**When** I create or rename a Flashcard to it
**Then** I get a field-level error and nothing changes

**Given** an existing Flashcard
**When** I rename it
**Then** the new name is reflected everywhere it's referenced

**Given** an existing Flashcard
**When** I delete it
**Then** a confirmation names the Flashcard and its Card count, and on confirm the Flashcard, its Cards and their Scheduling Records are removed atomically

**Given** the Classes view and a Class's Folder list
**When** I look at the rows
**Then** Class and Folder rows show their Flashcard counts (and Card counts)

## Epic 3: Bulk Import

A user can paste line-delimited term/definition pairs or upload a CSV/Excel file, review and fix the parsed rows in the same editor as manual entry, and save them as Cards in one pass, with duplicates and malformed rows clearly flagged and reported without losing the valid rows in the same batch.

*Sprint Change 2026-11-17 (Stories 3.1, 3.2, via Story 12.2): the commit creates records for every learner of the Class (AD-9); only the Owner may import (`403` for a Member).*

### Story 3.1: Paste Import with Review Editor

As a user,
I want to paste term/definition pairs, check and fix them in the card editor, then save,
So that bulk capture is fast but I still control exactly what becomes a Card.

**Acceptance Criteria:**

**Given** I'm inside a Flashcard and open "Add cards", switch to Import and choose Paste
**When** I look at the panel
**Then** the target Flashcard is fixed to that Flashcard and shown in the header — there is no separate Import page

**Given** a pasted block and my chosen delimiter
**When** I press Preview
**Then** every line opens as an editable row in the import review editor (the same editor as Manual mode), labelled with its source line number, and nothing is saved yet

**Given** a malformed line (e.g. no delimiter)
**When** the editor opens
**Then** that row shows the reason inline and I can fix it in place

**Given** a line whose Term exactly matches (case-insensitive, trimmed) an existing Card's Term in the target Flashcard
**When** the editor opens
**Then** the row is flagged "Already in {Flashcard} — will be skipped", and editing its Term clears the flag

**Given** the editor with N valid rows and no edits
**When** I press Save
**Then** N Cards are created in that Flashcard (each with two fresh Scheduling Records) and visible in the Flashcard, with Preview + Save taking under 5 seconds of system time

**Given** rows that are still invalid or still duplicate at Save, or rows I removed with ×
**When** I save
**Then** invalid rows are not created and are reported with line number + reason, duplicates (re-checked at Save) are skipped and reported, removed rows are neither created nor reported, and valid rows still save
**And** the results view shows exactly three grouped sections: Created (N), Duplicates skipped (N), Errors (N with line+reason)

### Story 3.2: CSV/Excel Import with Column Mapping and Review Editor

As a user,
I want to upload a CSV or Excel file, map its columns, and review the rows before saving,
So that a week's worth of notes-app vocabulary becomes cards in one pass without surprises.

**Acceptance Criteria:**

**Given** I'm inside a Flashcard, open "Add cards" → Import → Upload file, and upload a CSV/Excel file
**When** the column-mapping step appears
**Then** I can map file columns to the five Card fields regardless of their order, before anything is saved

**Given** I confirm the mapping
**When** the next step opens
**Then** the mapped rows appear in the same import review editor as paste import, labelled with source row numbers, with the same inline errors, duplicate flags and remove (×) buttons

**Given** some rows are still invalid at Save
**When** I save
**Then** those rows are reported with row number + reason while valid rows still save

**Given** a row's Term exactly matches (case-insensitive, trimmed) an existing Card's Term in the target Flashcard at Save
**When** I save
**Then** it is skipped and reported as a duplicate — the same rule and underlying logic as paste import
**And** if every row is malformed and I save without fixing any, Created shows (0), every row appears under Errors with line+reason, and nothing crashes

## Epic 4: Spaced Repetition Review Engine

A user can run a daily, keyboard-first review session: due cards are presented one at a time per direction, graded with a single keystroke, and correctly rescheduled per the classical SM-2 algorithm — with distraction-free focus mode in place. New Cards are introduced deliberately through a Flashcard's card viewer and Learn session; Review only brings back Cards already learned. The user chooses which Recall Directions they study (both by default); "learned" is tracked per direction, so a graded direction joins Review without waiting for the other.

*Sprint Change 2026-11-17 (Story 12.1): Scheduling Records are per learner. 4.2's grade route loads the caller's record only (AD-4); 4.3, 4.6, 4.8 and 4.9's queue, Learn route and predicates filter by `userId` (AD-14) and, from Story 12.4, include Shared Classes. Behaviour for a single learner is unchanged.*

### Story 4.1: SM-2 Scheduling Engine

As the builder,
I want a pure, unit-tested SM-2 scheduling engine,
So that every grade produces a mathematically correct, portfolio-quality next interval/ease/repetition regardless of which UI or API path calls it.

**Acceptance Criteria:**

**Given** a Scheduling Record at any state
**When** a passing grade (Hard/Good/Easy, quality 3/4/5) is applied
**Then** `repetitions` increments, `ease_factor` updates per the classical SM-2 formula (floored at 1.3), and `interval` follows Step1=1/Step2=6/`round(prev_interval × prev_EF)` at 3rd+ repetition

**Given** any state
**When** grade "Again" (quality 1) is applied
**Then** `repetitions` resets to 0, `interval` resets to 1 day, and `ease_factor` is left completely unchanged

**Given** repeated low grades
**When** applied consecutively
**Then** `ease_factor` never drops below 1.3

**Given** the same `repetitions` count entering a review
**When** Hard, Good, or Easy is applied in separate scenarios
**Then** all three produce an identical next interval, diverging only in resulting `ease_factor`
**And** every worked example in the PRD addendum passes as an exact-match unit test, with no network/DB/browser dependency

### Story 4.2: Grade a Card & Persist Scheduling Update

As a user,
I want my grade on a card to update its schedule correctly and durably,
So that the next time I see it reflects how well I actually knew it.

**Acceptance Criteria:**

**Given** a due Scheduling Record
**When** I submit a Grade via `POST /api/review/grade`
**Then** `applyGrade` computes the new state and it's persisted inside one transaction — the only path allowed to write those fields

**Given** a Card with both directions due
**When** I grade one direction
**Then** the other direction's Scheduling Record is unaffected

**Given** the fixed grade-to-quality mapping
**When** I submit Again/Hard/Good/Easy
**Then** it maps to quality 1/3/4/5 exactly
**And** an unauthenticated or invalid request is rejected per the standard auth/validation conventions

### Story 4.3: Due-Queue Review Session (keyboard-first)

As a user,
I want to review my due cards one at a time with keyboard-only controls,
So that daily study stays fast and frictionless.

**Acceptance Criteria:**

**Given** due Scheduling Records of learned Cards exist (Story 4.6)
**When** I open Review
**Then** due entries from all Classes are presented one at a time, prompt side first, ordered oldest-due-first

**Given** I'm viewing a Class or a Folder
**When** I choose "Review this class" or "Review this folder"
**Then** the session contains only that scope's due entries and otherwise behaves exactly like the default session (amended by Sprint Change 2026-11-14: clearing a scoped session does not by itself complete the Clear Review quest, FR-19)

**Given** a Card due in both directions
**When** it appears
**Then** it shows as two separate, independently-gradable queue entries

**Given** a card showing its prompt
**When** I press Space
**Then** it flips to reveal the answer, no mouse needed
**And** pressing Space or clicking again flips it back; grading stays available

**Given** the answer is revealed
**When** I press 1–4 or J/K/L/;
**Then** the Grade is submitted and the next entry appears with no perceptible lag (sub-100ms, via optimistic update)
**And** on mobile, tapping the card flips it, and swiping in any of the four directions submits the corresponding grade, layered on top of the grade buttons' own tap targets

### Story 4.4: Daily New-Card Batch Cap — REMOVED

Removed by Sprint Change 2026-11-13 (retired with FR-10). New Cards are introduced only through Learn (Story 4.8). The story number is not reused.

### Story 4.5: Focus Mode

As a user,
I want all non-essential chrome hidden during an active review session,
So that I can concentrate without distraction.

**Acceptance Criteria:**

**Given** I enter a Review or Learn session
**When** it starts
**Then** the app bar (formerly the sidebar), realm badge, and other non-essential chrome are hidden — only the card and recall controls are visible

**Given** I exit review (queue cleared or I navigate away)
**When** I leave
**Then** normal navigation and chrome are restored
**And** when nothing is due, the Empty due-queue state shows a calm line (the realm and quest count are added by Story 5.1, Sprint Change 2026-11-14), and either up to 3 Flashcards with Unlearned Cards (each linking to its page) or, when none exist, a "+ Add card" button — instead of the sidebar-less review card

*Build order (Sprint Change 2026-11-13, 2026-11-13b): 4.6 → 4.7 → 4.8 → 4.9 → 4.5.*

### Story 4.6: Learned Marker & Learned-Only Review Queue

As a user,
I want Review to bring back only Cards I have already learned,
So that new Cards don't flood my daily session before I've studied them.

**Acceptance Criteria:**

**Given** the migration runs
**When** it completes
**Then** every SchedulingRecord has `firstGradedAt` (nullable) and every record with `interval > 0` is backfilled with `firstGradedAt = updatedAt`

**Given** a record with `firstGradedAt = null`
**When** it is graded via `POST /api/review/grade`
**Then** `firstGradedAt` is set to now
**And** a later grade never changes it

**Given** a Card created by any path
**When** it is saved
**Then** both of its records have `firstGradedAt = null` (AD-9)

**Given** an Unlearned Card whose records are due
**When** I open Review (default, class or folder scope)
**Then** neither record appears
**And** a learned Card's due records still do

**Given** `GET /api/review/queue?flashcardId=…`
**When** it is called
**Then** it returns 400 (the flashcard scope moved to Learn)
**And** "Review this flashcard" is removed from the Flashcard page
**And** learned/unlearned is computed only through the shared AD-14 predicate, which is unit-tested

### Story 4.7: Flashcard Card Viewer

As a user,
I want to flip through a Flashcard's Cards on its page,
So that I can get familiar with them before I'm graded.

**Acceptance Criteria:**

**Given** a Flashcard with N Cards
**When** I open it
**Then** a card viewer above the Cards list shows Card 1 Term-side first with "1 / N", Cards in list order

**Given** the viewer
**When** I press Space or click the card
**Then** it flips either way

**Given** the viewer
**When** I press → / ← (or the buttons)
**Then** the next/previous Card shows Term-side first
**And** ← is disabled on Card 1 and → on Card N (no wrap-around)

**Given** focus is in a field or the Add cards panel is open
**When** I press Space or an arrow key
**Then** the viewer ignores it
**And** Space never scrolls the page

**Given** any viewing
**Then** no Scheduling Record changes

**Given** an empty Flashcard
**Then** the viewer is not shown and the existing empty state is

**Given** mobile
**When** I swipe left/right on the viewer
**Then** it moves → / ←
**And** "Learn" is the page's primary button directly below the viewer; "Add cards" is secondary
**And** UI conforms to DESIGN.md `components.card-viewer` in both themes

### Story 4.8: Learn Session

As a user,
I want a Learn session per Flashcard,
So that I grade new Cards deliberately and they then join my daily Review.

**Acceptance Criteria:**

**Given** `GET /api/review/learn?flashcardId=…`
**When** it is called
**Then** it returns the Flashcard's unlearned records (Cards in creation order, each Card's two directions together, Term→Definition first) followed by its due records of learned Cards (oldest-due-first), plus counts `{ newCards, due }`
**And** 401 / 400 / 404 behave like the queue route

**Given** the Flashcard page
**Then** the Learn button reads "Learn · {newCards} new · {due} due" (zero parts omitted; just "Learn" when both are 0)

**Given** I press Learn
**When** the session starts
**Then** the same session screen as Review runs (flip, keys, swipe, optimistic grade, 409 handling) scoped to this Flashcard, with the header naming it

**Given** I grade an entry Again in a Learn session
**When** the rest of the queue has been shown
**Then** that entry appears again at the end of the session, and keeps returning until I grade it Hard, Good or Easy
**And** only its first grade (Again) is sent to `POST /api/review/grade`; the repeats are practice and never POST, so the record stays due tomorrow and no 409 occurs

**Given** I grade both directions of a new Card
**When** I next open Review on its due date
**Then** it appears there

**Given** nothing is left to learn or review in the Flashcard
**Then** a calm line "Nothing left to learn in {Flashcard} right now." with a link back to the Flashcard shows
**And** Learn grades go through the same grade route (their `firstGradedAt` drives the Learn Flashcards quest, FR-19, Sprint Change 2026-11-14)
*Amended by Sprint Change 2026-11-13b: the queue now filters to studied directions and "learned" is per direction (Story 4.9). Story 4.8b added "Study all cards again" (unsaved practice).*

### Story 4.9: Study Directions Setting & Per-Direction Learned Model

As a user,
I want to choose whether I'm asked Term → Definition, Definition → Term, or both,
So that I study the recall skill I actually need.

**Acceptance Criteria:**

**Given** the migration runs
**Then** `User.studyDirections` exists (BOTH | TERM_TO_DEFINITION | DEFINITION_TO_TERM), every account is BOTH, and no Scheduling Record changes

**Given** Settings
**When** I pick one of the three options
**Then** it saves on change via `PATCH /api/settings` (Zod-validated; 401 without a session), a "Saved" status shows, and a failed save rolls the choice back with an inline error

**Given** I study only Term → Definition
**When** I open Review or Learn
**Then** no Definition → Term record appears, and the Learn counts count only Term → Definition

**Given** a Card whose Term → Definition is graded and Definition → Term is not (setting Both)
**When** its Term → Definition comes due
**Then** it appears in Review, and its Definition → Term still waits in Learn

**Given** I switch from one direction to Both
**Then** the newly studied direction's ungraded records appear in Learn, its graded due records in Review, and no Card leaves Review

**Given** I study only Definition → Term
**Then** the card viewer and the Learn practice run show the Definition side first

**Given** the predicates
**Then** `studiedDirections`, `learnedRecordWhere`, `unlearnedRecordWhere`, `learnedCardWhere` and `unlearnedCardWhere` live once in `packages/domain` (AD-14), are unit-tested for all three settings, and the queue, Learn and Flashcard-count routes use only them
**And** UI conforms to DESIGN.md (Study directions control) in both themes

*Build order (Sprint Change 2026-11-13b): 4.8 → 4.9 → 4.5. 4.5's Empty due-queue list of Flashcards with Unlearned Cards uses the 4.9 predicates.*

## Epic 5: Cultivation Progress & Data Safety

A user advances through a tu-tiên cultivation ladder by claiming two daily quests that grow with their Bộ; unclaimed quests cost double XP and can demote them. They see their realm, quests and basic stats (including the SM-2 retention curve) outside of review, and can trust the product with months of history — exporting it on demand and restoring it, with destructive operations always confirmed and atomic.

*Sprint Change 2026-11-14 replaced the streak with the cultivation progression: 5.1 rewritten, 5.6 and 5.7 added, 5.2–5.4 amended. Build order, merged with Epic 6 by Sprint Change 2026-11-14b: 5.1 (done) → 6.3 → 6.6 → 5.6 → 5.7 → 5.4 → 6.4 → 5.2 → 5.3 → 5.5 (6.5 removed by Sprint Change 2026-11-14c). Sprint Change 2026-11-14d makes 5.2 and 5.3 admin-only and merges Epic 7: 7.1 → 7.2 → 5.2 → 7.3 → 5.3 → 7.4 → 7.5 → 7.6 → 5.5. Sprint Change 2026-11-16 adds Epics 8–11 after Epic 7 and moves 5.5 to the very end; Sprint Change 2026-11-17 inserts Epic 12 before Epic 8: … 7.6 → 12.1 → 12.2 → 12.3 → 12.4 → 12.5 → 8.1 → … → 11.3 → 5.5.*

### Story 5.1: Cultivation Realms & XP Ledger

As a user,
I want a cultivation realm that rises with the XP I earn,
So that months of study show up as a rank I care about.

**Acceptance Criteria:**

**Given** the realm ladder
**Then** `packages/domain/cultivation.ts` defines the 90 levels and the XP each stage needs, exactly as the PRD addendum table (Nhất Bộ: Ngưng Khí Tầng 1–15, then Trúc Cơ … Dương Thực with Sơ kỳ / Trung kỳ / Hậu kỳ / Đại viên mãn; Nhị Bộ incl. Thiên Nhân Ngũ Suy's five suy; Tam Bộ incl. Không Kiếp's four Tôn ranks and Đạp Thiên Kiều's nine bridges; Tứ Bộ: Đạp Thiên Cảnh)
**And** `levelForXp(xp)` returns the Bộ, realm, stage, XP into the stage and XP needed, unit-tested at every realm boundary, at 0, and past Đạp Thiên Cảnh (XP keeps adding up, level stays final)

**Given** my total XP
**Then** the app bar shows the Realm badge ("Ngưng Khí · Tầng 3" + "5 / 20 XP"; originally at the sidebar bottom with an XP bar, now the avatar inside an XP ring, Sprint Change 2026-11-14b), hidden during focus mode (FR-11)
**And** the Empty due-queue state shows the realm in heading size where the streak was planned (closes the 4.5 deferred item), and the stale streak comment in `empty-due-queue.tsx` is updated

**Given** the schema
**Then** `User.cultivationXp` (default 0), `User.cultivationSettledThrough` (nullable date), `CultivationDay` and `XpEvent` are added in one additive migration (AD-15), deployed to Neon before the dev server runs
**And** applying the `XpEvent` deltas in order with a running floor at 0 always equals `User.cultivationXp`
**And** realm names render in Vietnamese; the rest of the copy stays in English

### Story 5.2: Data Export/Backup

As an admin,
I want to export one user's full Card + Scheduling Record + cultivation history on demand,
So that no user loses months of study data.

**Acceptance Criteria:**

**Given** I am an admin on a user's page and I trigger export
**When** it completes
**Then** I receive a JSON file containing every Class, Folder, Flashcard and Card (with its Flashcard), both Scheduling Records per Card, and the cultivation section (XP, settledThrough, CultivationDay snapshots, XpEvents) — sufficient to reconstruct state
**And** export is strictly user-initiated/on-demand, no scheduled export job
**And** the payload conforms to the single shared `backupExportSchema` also used by restore
**And** the export includes `user.studyDirections`
**And** each Scheduling Record's `firstGradedAt` is exported verbatim
**And** each Class's `color` is exported (Sprint Change 2026-11-14b; built after Story 6.4)
**And** the route is `GET /api/admin/users/[id]/export`, behind `requireAdmin()`: a non-admin gets `403` and no Settings export control exists (Sprint Change 2026-11-14d; needs Story 7.1)
**And** one function builds the payload for a `userId`, and Story 7.3 reuses it
*Sprint Change 2026-11-17 (Story 12.5): the payload covers owned Classes with `members[]` and the user's own records, plus a `sharedClasses[]` reference list (AD-10).*

### Story 5.3: Restore from Backup

As an admin,
I want to restore a previously-exported backup into a user's account,
So that a user can recover their data if something goes wrong.

**Acceptance Criteria:**

**Given** a valid export file
**When** I restore it
**Then** the Class → Folder → Flashcard structure is recreated and every Card is recreated in its original Flashcard with both Scheduling Records in exactly their exported state and the cultivation section is restored verbatim

**Given** the target user's account already has data
**When** I attempt a restore
**Then** I must explicitly confirm, with the user named, before it proceeds — restore replaces existing data, never a silent merge/overwrite
**And** the restore runs inside one transaction: every row changes or none do, even on a partial failure
**And** each Scheduling Record's `firstGradedAt` is restored verbatim
**And** `user.studyDirections` is restored
**And** each Class's `color` is restored; a backup without it restores with colours assigned by creation order (Sprint Change 2026-11-14b)
**And** the route is `POST /api/admin/users/[id]/restore`, behind `requireAdmin()`, and the structured log names the target user (Sprint Change 2026-11-14d)

**Given** a restore completes
**Then** `cultivationSettledThrough` is set to yesterday, so no penalty is charged for days between the export and the restore
*Sprint Change 2026-11-17 (Story 12.5): restore re-attaches members whose emails resolve, with default records, and ignores `sharedClasses` (AD-10).*

### Story 5.4: Cultivation & Stats Page

As a user,
I want one page with my realm, today's quests, card totals, and SM-2 retention curve,
So that I can observe my progress and trust the scheduling is working correctly.

**Acceptance Criteria:**

**Given** I navigate to Cultivation (outside active review; it replaces Stats in the main nav, UX-DR19)
**When** it loads
**Then** I see my realm and stage with its XP bar, total XP, today's quest list (Story 5.6), an XP-over-time chart from `XpEvent`, total Cards (learned / unlearned, counted over my studied directions), and a visualization of Scheduling Records' distribution by interval (or review-outcome history) per Recall Direction

**Given** the Cultivation page
**Then** it shows a Realm Ladder (UX-DR24): all 19 realms in order from lowest to highest, each with its avatar (UX-DR23) and its Vietnamese name
**And** my current realm is highlighted and scrolled into view on load, realms I have passed look reached and realms ahead look dimmed
**And** the highlight is never colour alone: the current realm also carries a "Current" label and the stage is written out ("Ngưng Khí · Tầng 3")
**And** after a breakthrough or a demotion (Stories 5.6, 5.7) the highlight moves to the realm `levelForXp` returns
**And** below 640px the ladder scrolls horizontally, each realm is reachable by keyboard, and avatars stay decorative (empty alt, realm name as text)
**And** the ladder reads its realm list from `packages/domain/cultivation.ts`, not a second copy

**Given** I've just graded cards
**When** I view Stats afterward
**Then** it reflects the latest state without a session-tied reload requirement
**And** the view is reachable from normal navigation at any time

### Story 5.5: Cross-Cutting Accessibility & Microcopy Pass

As a user,
I want consistent accessibility, pointer feedback and tone across every screen built so far,
So that the app feels like one coherent, trustworthy product.

**Acceptance Criteria:**

**Given** both themes
**When** checked against WCAG AA
**Then** all text/background combinations meet 4.5:1 contrast — matching the measured "Pastel Frame" ratios recorded in DESIGN.md (text on the five tints included), and the non-text 3:1 gaps listed there are closed or accepted in writing (Sprint Change 2026-11-14b), including the Planner surfaces — Tasks, Categories modal, Pomodoro screen, Calendar grid, tray and conflict border, music player (Sprint Change 2026-11-16) — and the sharing surfaces — Share modal, bell and Invitations panel, Shared Class tiles and read-only Member pages (Sprint Change 2026-11-17)

**Given** any interactive element
**When** focused via keyboard
**Then** a clearly visible focus-ring appears, and tab order follows reading order on every surface

**Given** any button or clickable area (buttons, icon buttons, Class/Folder/Flashcard tiles and rows, dock items, tabs, toggles, links styled as buttons, and custom `role="button"` elements)
**When** the pointer hovers it
**Then** the cursor is `pointer`, including on the Admin screens (list, user page, dialogs) and the Planner surfaces (task rows, plan strip, calendar blocks and tray chips, player controls; Sprint Change 2026-11-16)
**And** a disabled control shows `not-allowed` (or `default` where "not-allowed" would mislead) and does not react to hover
**And** non-interactive text and surfaces keep the default cursor
**And** the rule is applied once, globally (a base style for `button`, `[role="button"]`, `a[href]` and `summary`), not repeated per component, and any element that needed an exception is recorded in the story (Sprint Change 2026-11-14c)

**Given** all user-facing copy
**When** reviewed
**Then** it follows the direct, imperative Voice and Tone table in `EXPERIENCE.md` — no cheerleading, emoji, or mascot voice

### Story 5.6: Daily Quests

As a user,
I want two daily quests that grow with my Bộ and that I tick off myself,
So that each day has a clear target and finishing it feels earned.

**Acceptance Criteria:**

**Given** I open Cultivation for the first time on a local day
**Then** a `CultivationDay` snapshot is created with Learn Flashcards (target = my Bộ number: 1 Nhất Bộ, 2 Nhị Bộ, 3 Tam Bộ, 4 Tứ Bộ) and Clear Review, their XP (10 Nhất Bộ, 20 Nhị Bộ, 40 Tam/Tứ Bộ) and their skip flags
**And** realm changes later that day don't change today's targets

**Given** a quest's condition is not met
**Then** its checkbox is disabled and shows its progress ("0 / 1 Flashcards", "12 due left") and the reason

**Given** a quest's condition is met
**When** I tick it
**Then** `POST /api/cultivation/quests/[kind]/claim` re-checks the condition server-side, writes `XpEvent(+xp)`, marks it claimed and returns my new XP and realm
**And** a second claim of the same quest that day is rejected with no extra XP

**Given** a quest's condition is met but it is not ticked
**Then** its row says "Done. Tick to claim before the day ends."

**Given** nothing was due at the start of the day, or no Flashcard had unlearned records
**Then** Clear Review, or Learn Flashcards, shows as skipped ("Nothing to do today.") and can't be claimed

**Given** fewer Flashcards with unlearned records than my target
**Then** the Learn target that day is the number available

**Given** Learn Flashcards
**Then** a Flashcard counts once all its unlearned records in my studied directions are learned and the last one was first-graded today (AD-14)

**Given** Clear Review
**Then** it is met once at least one record learned before today was graded today and the due queue (all Classes, studied directions) is empty

**Given** the quest rules
**Then** neither quest reads grade values (SM-C1)
**And** both condition evaluators are pure domain functions, unit-tested including the skip and reduced-target cases

**Given** I reach a new stage by claiming
**Then** a quiet "Breakthrough: {realm · stage}" notice appears, with no modal or animation beyond the XP bar fill
**And** UI conforms to DESIGN.md (Quest row, Realm badge) in both themes

### Story 5.7: Day Settlement & Penalties

As a user,
I want unclaimed quests to cost me,
So that skipping study has real weight.

**Acceptance Criteria:**

**Given** past days after `cultivationSettledThrough`
**When** I next load Cultivation or claim a quest
**Then** each day through yesterday is settled in order in one transaction: −2 × XP per quest that was neither claimed nor skipped (even if its work was done), then `cultivationSettledThrough` moves forward

**Given** a day I never opened the app
**Then** its quests are rebuilt from my Bộ after the previous day settled, with skip flags derived from the data, and are penalized the same way

**Given** penalties larger than my XP into the current stage
**Then** I drop stages, realms or a whole Bộ as `levelForXp` says (the next day's targets and XP shrink with it), and XP never goes below 0

**Given** cultivation runs for the first time on my account
**Then** `cultivationSettledThrough` is set to yesterday and no earlier day is penalized

**Given** settlement runs twice at once (two tabs, or two requests at the same time)
**Then** each day is penalized exactly once

**Given** a settlement that charged XP
**Then** the next Cultivation view shows one quiet notice per settled range ("Nov 12: 2 quests missed, −40 XP. Now Ngưng Khí · Tầng 9.")
**And** `settleDays` is unit-tested for a single missed day, a 30-day absence, demotion across a realm and a Bộ boundary, the 0 floor, a DST day, and skipped quests

## Epic 6: Pastel Frame & Navigation

A user gets the refreshed look (a dark frame with a top bar, pastel tiles and a realm avatar), can reach every destination on a phone, and can give each Class its own colour.

*Added by Sprint Change 2026-11-14b. Stories 6.1 and 6.2 record work already built on `ui/big-ui-update`. Build order: 6.3 → 6.6 → (Epic 5 stories) → 6.4 → (5.2, 5.3) — see Epic 5. 6.5 removed by Sprint Change 2026-11-14c.*

### Story 6.1: Pastel Frame Shell and Tiles (built)

As a user,
I want the refreshed look across the whole app,
So that it feels like one coherent, friendly product.

**Acceptance Criteria:**

**Given** any shell route at 640px or wider
**Then** I see the dark frame with the top app bar, the inset light panel, and the Realm badge at the bar's right end (UX-DR4, UX-DR6)

**Given** Classes, a Class's Folders, or a Folder's Flashcards
**Then** they are tiles in a 1, 2 or 3 column grid with a "..." menu (UX-DR5)

**Given** Review or Learn in focus mode
**Then** the app bar is absent from first paint, with and without JavaScript

**Given** a first visit with no stored theme
**Then** the theme is light, and a stored dark choice loads dark with no flash (UX-DR16)

**Given** the Review and Learn grade buttons
**Then** they are the four pastel pills (UX-DR3)

*Status: built and committed (`e8fe617`); spec `spec-restyle-pastel-frame.md`; 138 of 138 e2e tests pass.*

### Story 6.2: Realm Avatar (built)

As a user,
I want an avatar that changes with my realm,
So that advancing through the ladder is visible at a glance.

**Acceptance Criteria:**

**Given** my realm
**When** the Realm badge shows
**Then** it shows the avatar for that realm (19 looks) inside the XP ring, with the realm, stage and XP written out beside it (UX-DR23)

**Given** I move to a higher realm
**Then** the avatar gains more detail (aura, core, halo, swords, rays, crown) per DESIGN.md, and a lower realm after a demotion shows the lower look

**Given** reduced motion
**Then** the slow ray turn at Bộ 3 and up stops

*Status: built and committed (`92167eb`).*

### Story 6.3: Mobile Dock

As a user on a phone,
I want a way to navigate,
So that I can reach Settings, Cultivation and Log out below 640px.

**Acceptance Criteria:**

**Given** a viewport under 640px outside focus mode
**Then** a floating dock shows Review, Classes, Cultivation and Settings, with the current destination raised, clear of the device's bottom safe area (UX-DR20)

**Given** a viewport of 640px or wider
**Then** the dock is not shown and the app bar is

**Given** a Review or Learn session
**Then** the dock is hidden, as the app bar is

**Given** the dock
**Then** every item is reachable and operable by keyboard with a visible focus ring, and the page content is not covered by the dock when scrolled to the end
**And** the dock has no Search button (quick search was removed, Sprint Change 2026-11-14c)

### Story 6.4: Class Colour

As a user,
I want each Class to have its own colour,
So that I can tell my material apart at a glance.

**Acceptance Criteria:**

**Given** the Class create modal
**Then** I can pick one of five colours; the default is the next colour in order (UX-DR22)

**Given** an existing Class
**When** I choose Colour from its "..." menu or rename it
**Then** I can change its colour, and its Class tile, Folder tiles and Flashcard tiles show the new colour at once

**Given** Classes that existed before this story
**Then** the migration gives each a colour by creation order, and nothing else changes

**Given** the colour
**Then** the Class name and breadcrumb remain the primary cue; colour is never the only one
**And** the export includes `color` and restore reads it (Stories 5.2 and 5.3), validated by `backupExportSchema`
**And** `color` is validated by Zod as one of the five values on create and update (AD-6), and the migration is deployed to Neon with the code

### Story 6.5: Quick Search — REMOVED

Removed by Sprint Change 2026-11-14c (not needed; FR-20 retired). The story number is not reused.

### Story 6.6: Input Border Contrast

As a user,
I want input fields to have a visible boundary,
So that I can see where to type.

**Acceptance Criteria:**

**Given** the `border` token on the content panel and on white cards in both themes
**Then** it reaches at least 3:1 against `bg` and `card`, measured and recorded in DESIGN.md

**Given** inputs, selects and the Add cards fields
**Then** they use the new border and keep their focus and error states

**Given** the tile edges, card hairlines and XP ring track
**Then** each is either brought to 3:1 or recorded in DESIGN.md as accepted, with the reason
**And** the existing e2e suite still passes

## Epic 7: Administration

An admin sees every user with their level, opens a read-only view of a user's data, exports and restores it, and can disable, reset the password of, or delete a user. *Added by Sprint Change 2026-11-14d. Build order: 7.1 → 7.2 → 5.2 → 7.3 → 5.3 → 7.4 → 7.5 → 7.6 → 5.5.*

### Story 7.1: Roles, Admin Seed and Guard

As the owner,
I want an admin role that only the server can grant,
So that admin features are protected in one place.

**Acceptance Criteria:**

**Given** the schema
**Then** `User` has `role` (`user` by default) and a disabled flag, added by an additive migration deployed to Neon with the code

**Given** `ADMIN_EMAILS` lists an email
**When** the app starts
**Then** that account has role `admin`, and the variable is validated by the Config Zod schema
**And** no route or screen changes a role

**Given** any `/api/admin/**` request
**When** it has no session
**Then** it returns `401`; when the session is not an admin it returns `403`, both in the standard error envelope
**And** every admin route uses the single `requireAdmin()` helper (AD-16)

**Given** I am an admin
**Then** the menu (app bar and dock) shows **Admin**, and a normal user never sees it

**Given** this story
**Then** it records whether Better Auth's `admin` plugin fits the installed version, and uses it or does not

### Story 7.2: User List with Levels

As an admin,
I want to see every user and their level,
So that I know where each person stands.

**Acceptance Criteria:**

**Given** I open Admin
**Then** a table lists every user with email, creation date, status, realm, level and XP, paginated, read-only

**Given** I select a row
**Then** I go to that user's page (Story 7.3)

**Given** a non-admin requests the list
**Then** the request returns `403`

### Story 7.3: Read-only User View

As an admin,
I want to see a user's full data without being able to change it,
So that I can help and check their account.

**Acceptance Criteria:**

**Given** I open a user's page
**Then** it shows that user's data as the `backupExportSchema` payload built by the Story 5.2 function: the Class → Folder → Flashcard → Card tree, Scheduling Records and cultivation
**And** a banner states "Read-only. You are viewing {email}'s data."
**And** there is no control to edit a Card, grade, or claim a quest

**Given** the user page
**Then** it offers Export and Restore (Stories 5.2, 5.3) and the actions of Stories 7.4 to 7.6
*Sprint Change 2026-11-17 (Story 12.5): owned Classes show member counts and a "Member of N shared classes" line.*

### Story 7.4: Disable / Enable User

As an admin,
I want to disable and re-enable an account,
So that I can stop access without deleting data.

**Acceptance Criteria:**

**Given** I disable a user
**Then** their sessions are deleted at once, and login is refused until I enable the account again
**And** their data is untouched

**Given** I try to disable myself
**Then** the action is refused
**And** the last admin can never be disabled

### Story 7.5: Reset User Password

As an admin,
I want to set a new password for a user,
So that a locked-out user can get back in.

**Acceptance Criteria:**

**Given** I enter a new password of at least 8 characters for a user
**Then** it is stored hashed as at registration, and the user's sessions are deleted
**And** I can never read any password

### Story 7.6: Delete User

As an admin,
I want to delete a user and all their data,
So that an account can be removed for good.

**Acceptance Criteria:**

**Given** I choose Delete on a user
**Then** a dialog asks me to retype their email, and Delete stays disabled until it matches
**And** deletion removes the account and everything scoped to it in one `$transaction`

**Given** I try to delete myself, or the last admin
**Then** the action is refused
*Sprint Change 2026-11-17 (Story 12.5): the transaction also removes the user's memberships, invitations and records in Shared Classes; Classes they own are deleted for every learner (AD-16).*

## Epic 8: Planner — Tasks & Categories

A user reaches a **Planner** item in the nav and keeps free-form tasks per day with a category, an estimate and an optional start time; overdue tasks are moved to today by one manual action; marking a task done earns XP. *Added by Sprint Change 2026-11-16. Build order: 8.1 → 8.2 → 8.3 → 8.4 → 8.5 (added by Sprint Change 2026-12-28).*

### Story 8.1: Planner Shell and Navigation

As a user,
I want a Planner destination in the nav,
So that tasks, calendar and pomodoro live in one place.

**Acceptance Criteria:**

**Given** the app bar or dock
**Then** a fifth item **Planner** (sixth for an admin) links to `/planner` (UX-DR25); labels and icon-only rules follow UX-DR4 / UX-DR20

**Given** `/planner`
**Then** a segment switcher (`components.mode-switcher`) offers Tasks (default), Calendar, Pomodoro; the chosen segment is in the URL (`/planner/calendar`) and survives reload; arrow keys move between options

**Given** Calendar or Pomodoro before their epics ship
**Then** a one-line "Coming with Epic 9/10" placeholder, no broken controls
**And** focus mode (FR-11) is unaffected; the nav e2e tests are updated for five items (six for an admin)

### Story 8.2: Task Categories

As a user,
I want categories with a colour,
So that tasks are easy to tell apart.

**Acceptance Criteria:**

**Given** the migration
**Then** `TaskCategory` and `Task` exist, `XpEvent.questKind` is nullable and `XpEventReason` has `FOCUS_SESSION` and `TASK_DONE`; deployed to Neon with the code; existing XpEvents are unchanged and the AD-15 ledger check still passes

**Given** Planner → Tasks
**When** I open "Categories"
**Then** I can create (name + one of the five tints, default the next in order), rename, recolour and delete; names are unique per user case-insensitively with a field-level error (AD-6)

**Given** a Category with Tasks
**When** I delete it
**Then** a modal offers "Move tasks to …" (default, Category picker) or "Delete tasks too" (danger); either runs in one transaction (AD-11) and logs a structured line

**Given** a user with no Categories
**Then** the first Task creation offers to create one inline
**And** UI conforms to DESIGN.md (tint picker reused from Class colour) in both themes

### Story 8.3: Tasks per Day

As a user,
I want to list what I'll do on a day with an estimate,
So that the day has a budget.

**Acceptance Criteria:**

**Given** Planner → Tasks
**Then** I see one local day (today by default) with ← / → and a date field, and its Tasks in order (UX-DR26): Category chip, title, optional start time, mono "actual / estimate" (in `warning` when actual > estimate)

**Given** I add a Task
**When** I save title, Category, day, estimate (≥ 5 min) and an optional start time
**Then** it appears at once via `POST /api/planner/tasks`; missing or invalid fields give field-level errors (AD-6)

**Given** a Task
**When** I edit it (`PATCH /api/planner/tasks/[id]`)
**Then** changes apply at once; the estimate is never changed except by me

**Given** a Task
**When** I mark it done
**Then** `POST /api/planner/tasks/[id]/done` sets `status = DONE`, writes one `XpEvent(TASK_DONE, +5 / 10 / 20 / 20 by Bộ)` once (`xpAwardedAt`) in the same transaction as `cultivationXp`, and the Realm badge updates; reopening keeps the XP and a second done never awards again

**Given** a Task
**When** I delete it
**Then** it and its sessions are removed; a confirm names the Task

**Given** a Task whose start time is 23:30 with a 90-minute estimate
**Then** it belongs to that day (AD-8) even though its plan would end after midnight

**Given** no Task on the shown day
**Then** "Nothing planned for {day}." and a primary "+ Add task"
**And** `plannerXp(bộ, kind)` is unit-tested at all four Bộ; every route is 401 without a session and scoped to the user

### Story 8.4: Overdue Tasks and Move to Today

As a user,
I want to see what I didn't finish and bring it forward in one action,
So that nothing moves without me.

**Acceptance Criteria:**

**Given** open Tasks on past days
**When** I open Tasks
**Then** an Overdue strip "N overdue" shows with one button "Move all to today"

**When** I press it
**Then** `PATCH /api/planner/tasks/move-overdue` sets each overdue Task's day to today in one transaction, keeps its start time if set, keeps its estimate and logged minutes, logs a structured line, and the strip disappears

**Given** no overdue Task
**Then** neither strip nor button shows
**And** nothing ever moves a Task without this action (no job, no on-open prompt); API-tested incl. a Task with logged minutes above its estimate

### Story 8.5: Repeating Tasks

As a user,
I want a task to repeat on a schedule,
So that I plan a habit once instead of adding it every day.

*Added by Sprint Change 2026-12-28.*

**Acceptance Criteria:**

**Given** the Add or Edit task form
**Then** a Repeat field, "Does not repeat" by default, offers the choices named after the chosen day: Daily, Weekly on {weekday}, Monthly on the {nth} {weekday} (first to fourth), Monthly on the last {weekday} (when it is the last), Annually on {date}, Every weekday (Monday to Friday), Custom…

**Given** I choose Custom…
**Then** I can set every N days, weeks, months or years; the weekdays of a weekly rule; date, nth or last weekday for a monthly rule; and an end: never, on a date, or after N occurrences; invalid values give field-level errors (AD-6)

**Given** a Repeating Task
**When** I open any day or week the rule covers
**Then** its occurrence is there once, as an ordinary Task with its own status, logged minutes and XP (AD-20)

**Given** an occurrence I missed
**Then** it stays on its day, is not in "N overdue" and "Move all to today" leaves it

**Given** an occurrence
**When** I save an edit or delete it
**Then** I choose "This task" or "This and following tasks"; earlier occurrences never change, a later one that is done or has logged minutes is kept, and a deleted occurrence never comes back

**Given** a drag in Calendar or a move on the board
**Then** only that occurrence changes, with no question
**And** export, restore and Category delete carry the repeat rules; the rule logic is unit-tested in the domain; the migration is deployed to Neon with the code

### Story 8.6: Task Note

As a user,
I want to write down what a task involves,
So that I see what to do without opening it.

**Acceptance Criteria:**

**Given** the Add or Edit task form
**Then** an optional "Note" field takes up to 2000 characters

**Given** a Task with a note
**Then** its board card shows the whole note under the title, line breaks kept; a blank note shows nothing

**Given** a Repeating Task
**Then** its occurrences start with the rule's note; editing the note asks "This task" or "This and following tasks"
**And** export and restore carry the note, and a file without one restores with none; the migration is deployed to Neon with the code

## Epic 9: Planner — Pomodoro

A user starts a Pomodoro from a task; the app builds a binding plan from the remaining estimate, runs it on a server-truth timer, asks "Done?" at the end, allows at most two extra sessions per task, logs every focus session and awards XP for each. *Added by Sprint Change 2026-11-16. Build order: 9.1 → 9.2 → 9.3 → 9.4.*

### Story 9.1: Pomodoro Plan Engine and Settings

As the builder,
I want a pure plan function and user settings,
So that every screen agrees on the plan.

**Acceptance Criteria:**

**Given** `packages/domain/pomodoro.ts`
**Then** `planPomodoro(remaining, settings)` returns focus and breaks in turn (a long break after every N focus sessions), the last item cut to what is left, exactly `remaining` long; 90 with defaults → 25·5·25·5·25·5; unit-tested at 0, 10, 25, 50, 90, 100 and the long-break boundary, with no network, DB or browser dependency (AD-1, AD-12)
**And** `remainingMinutes`, `overrunSessionsUsed`, `blockMinutes` and `plannerXp` are pure and tested

**Given** the migration
**Then** `PomodoroSession` and `User.pomodoroSettings` (JSON, default `{ focus: 25, shortBreak: 5, longBreak: 15, longBreakEvery: 4 }`) exist, with the partial unique index `(userId) WHERE endedAt IS NULL`; deployed to Neon with the code

**Given** Settings
**Then** a Pomodoro card lets me set focus, short break, long break (5–90 min) and long-break-every (2–8) via `PATCH /api/planner/settings` (Zod-validated), saved on change with a quiet "Saved" and rollback on error (as the Study directions control)
**And** `backupExportSchema` is not touched here (Story 9.4)

### Story 9.2: Server-Truth Sessions

As a user,
I want the timer to survive reloads and devices,
So that I trust it.

**Acceptance Criteria:**

**Given** a Task
**When** `POST /api/planner/sessions { taskId, kind, overrun }`
**Then** a session starts with `startedAt = now` and `plannedMinutes` taken from the plan's next session of that kind; the response carries `startedAt` and `plannedMinutes`

**Given** a running session
**When** I start another (same or another Task)
**Then** `409` in the standard error envelope; two concurrent starts yield exactly one row (API-tested)

**Given** a session whose planned end has passed
**When** any `/api/planner/**` route is called
**Then** it is closed at its planned end with `actualMinutes = plannedMinutes` before the route proceeds (AD-17)

**When** `POST /api/planner/sessions/[id]/end`
**Then** `endedAt = now`, `actualMinutes = min(elapsed, planned)`; a `FOCUS` session with ≥ 1 actual minute writes one `XpEvent(FOCUS_SESSION, +1 / 2 / 4 / 4 by Bộ)` and updates `cultivationXp` in the same transaction; a `BREAK` writes no XP

**Given** `overrun = true`
**When** the Task already has two overrun sessions
**Then** `409`
**And** `GET /api/planner/sessions/running` returns the running session or none; every write logs a structured line; the sleep/offline rule is recorded in the spec (see `deferred-work.md`)

### Story 9.3: Pomodoro Screen

As a user,
I want to run my task's plan and be asked at the end,
So that the estimate is a real budget.

**Acceptance Criteria:**

**Given** Planner → Pomodoro with a Task chosen (from a Task row's "Start pomodoro" or a picker)
**Then** I see the Plan strip and the current session's large mono countdown derived from `startedAt` (UX-DR27), with Start / Stop

**Given** a reload, a tab switch or another device
**Then** the countdown shows the same remaining time (re-synced on visibility change)

**Given** a focus session ends
**Then** the break waits for Start (never automatic) and shows "Break · 5:00" quietly

**Given** the plan's last session ends
**Then** an inline Done card asks "Done?" with **Done** (marks the Task done, Story 8.3) and **Not yet**

**Given** Not yet
**Then** "+1 session (n of 2 left)" is offered while fewer than two overrun sessions exist; otherwise "Edit the estimate to continue." with an Edit link

**Given** Stop
**Then** the session ends early, its minutes are logged, and the strip shows what is left; nothing continues on its own

**Given** a Task with 50 logged of 90
**When** I open it
**Then** the plan is built from 40 (25 · 5 · 10); with nothing remaining only unused overrun sessions are offered

**Given** another session is running on a different Task
**Then** "A session is running on {Task} — {m:ss} left." with a link, and Start is disabled
**And** Space starts/stops, Esc closes the Done card; the Realm badge updates after each focus session; copy follows EXPERIENCE.md; UI conforms to DESIGN.md (plan-strip, countdown) in both themes

### Story 9.4: Planner in Export and Restore

As an admin,
I want a user's planner data in backups,
So that restore loses nothing.

**Acceptance Criteria:**

**Given** `backupExportSchema`
**Then** it has a `planner` section `{ settings, categories[], tasks[], sessions[] }` (AD-10); export (Story 5.2) writes it and restore (Story 5.3) restores it verbatim inside the existing transaction; a backup without it restores with no Planner data

**Given** the read-only user page (Story 7.3)
**Then** it shows the planner section
**And** the schema change is unit-tested; an API test round-trips export → restore with Planner data; user delete (Story 7.6) is verified to leave no Planner rows

## Epic 10: Planner — Calendar

A user sees the week as a time grid where each scheduled task is a block as long as its whole plan, drags tasks between times and days, and watches a block move to the real start when its Pomodoro begins. *Added by Sprint Change 2026-11-16. Build order: 10.1 → 10.2 → 10.3.*

### Story 10.1: Week Grid and Unscheduled Tray

As a user,
I want to see my week as blocks,
So that I know whether it fits.

**Acceptance Criteria:**

**Given** Planner → Calendar
**Then** a 7-day time grid (06:00–24:00 shown by default, scrollable to 00:00, a now-line) shows each Task with a start time as a block in its Category tint, as long as `blockMinutes`: the estimate, breaks included (UX-DR28), with the title and "90 min" inside

**Given** Tasks without a start time
**Then** they sit in an unscheduled tray above their day column

**Given** two blocks overlap
**Then** both are drawn side by side with the `error` conflict border and a "Conflict" caption; nothing moves or blocks

**Given** a done Task
**Then** its block is muted; a block past midnight continues into the next column but belongs to its start day

**Given** a viewport under 640px
**Then** a single day with ← / → replaces the week and the tray is a horizontal chip row
**And** the conflict border's contrast on each tint is measured and recorded in DESIGN.md (UX-DR13); every block and chip is reachable by keyboard

### Story 10.2: Drag to Reschedule

As a user,
I want to move tasks by dragging,
So that planning is fast.

**Acceptance Criteria:**

**When** I drag a block to another time or day
**Then** `PATCH /api/planner/tasks/[id]` sets day and start time (15-minute snap); the move is optimistic with rollback and an inline error on failure

**When** I drag a tray Task onto the grid
**Then** it gains a start time; dragging a block to the tray clears it

**Given** a block has keyboard focus
**Then** arrows move it 15 min / one day, Enter commits, Esc cancels (UX-DR29)
**And** a moved Task keeps its estimate, sessions and overrun count

### Story 10.3: Live Blocks

As a user,
I want the calendar to show what really happened,
So that it is a record, not a wish.

**Acceptance Criteria:**

**Given** a Pomodoro starts on a scheduled Task
**Then** `Task.startAt` is set to the session's `startedAt` and the block moves there (AD-17); a tray Task that starts gains that start time

**Given** an overrun session is added
**Then** the block lengthens by it

**Given** a session running now
**Then** its block shows a progress fill in the accent

**Given** a plan stopped early
**Then** the block is as long as the estimate, or longer once the logged and running sessions pass it
**And** no second copy of the planned time is kept anywhere (one `startAt`)

## Epic 11: Planner — Music

A user picks a Jamendo track per category (or per task), or changes it from the Pomodoro screen; it fades in with each focus session, out at its end, stays silent in breaks, and shows its attribution. *Added by Sprint Change 2026-11-16; amended 2026-11-18. Build order: 11.1 → 11.2 → 11.3.*

### Story 11.1: Jamendo Adapter

As the builder,
I want one music source behind an interface,
So that the timer never depends on it.

**Acceptance Criteria:**

**Given** this story starts
**Then** its spec records the current Jamendo API terms (the page was dated 2013 at planning time) and a listening check of `tags=lofi,chillout`; if either fails, the story stops and the music source is re-decided by a sprint change

**Given** `JAMENDO_CLIENT_ID`
**Then** it is required by the Config Zod schema from this story on (and set on Vercel before deploy); `apps/web/lib/music/jamendo.ts` implements `MusicSource` (AD-18)

**Given** `GET /api/planner/music/search?q=&tags=` and `GET /api/planner/music/[trackId]`
**Then** they return `{ id, title, artist, licence, licenceUrl, streamUrl, duration }` in the standard envelope, cached one hour; a Jamendo failure returns `502` in the error envelope and is logged; 401 without a session
**And** no other module makes outbound HTTP; the adapter is unit-tested against recorded responses

### Story 11.2: Track per Category and Task

As a user,
I want a track for each category,
So that starting a session picks the music for me.

**Acceptance Criteria:**

**Given** the migration
**Then** `TaskCategory.musicTrack` and `Task.musicTrack` (JSON `{ source, trackId }`, nullable) exist; deployed to Neon with the code; `backupExportSchema`'s planner section carries them

**Given** a Category's edit modal and a Task's edit
**Then** a "Music" field searches Jamendo and stores the chosen track; a Task's choice overrides its Category's; "None" is allowed; the last picked track is offered first
**And** attribution (title · artist · licence) is shown beside the field

### Story 11.3: Player in the Pomodoro Screen

As a user,
I want the music to follow the session and to change it without leaving the timer,
So that I rarely have to touch it, and can when I want to. *(Amended by Sprint Change 2026-11-18.)*

**Acceptance Criteria:**

**Given** a focus session starts with a track
**Then** an `<audio>` element plays it, fading in over 3 s; at the session's end it fades out over 3 s; breaks are silent

**Given** the player (UX-DR30)
**Then** it shows title · artist · licence link, pause, volume (remembered in `localStorage`) and a quiet "Change" control, nothing else

**Given** the user chooses "Change" in the player
**Then** the same Jamendo search as the Music field (Story 11.2) opens in place, last picked first, with "None", without leaving the screen

**Given** the user picks a track in the player
**Then** it is saved as the Task's `musicTrack` override (`PATCH /api/planner/tasks/[id]`), never onto the Category; if a focus session is playing, the new track fades in over 3 s, otherwise it plays at the next focus session
**And** choosing "None" clears the Task's override so the Task uses its Category's track again; pausing is how to silence the music

**Given** the track change fails to save or Jamendo is unreachable
**Then** the current music and the timer are unaffected and the one quiet line "Music unavailable — the timer continues." shows

**Given** Jamendo or the stream is unreachable
**Then** one quiet line "Music unavailable — the timer continues." shows and the session runs unchanged

**Given** a track longer than the session
**Then** it is cut by the fade-out; a shorter one loops until the fade-out
**And** `prefers-reduced-motion` changes nothing about the audio fades

## Epic 12: Shared Classes

An Owner invites registered users into a Class by email; the invitee accepts from a bell; from then on the Member studies the Class with their own schedule while the Owner alone edits it. *Added by Sprint Change 2026-11-17. Build order: 12.1 → 12.2 → 12.3 → 12.4 → 12.5, then Epic 8.*

### Story 12.1: Scheduling Records per Learner

As the builder,
I want every Scheduling Record to belong to one user,
So that two people can study the same Card independently.

**Acceptance Criteria:**

**Given** the migration
**Then** `SchedulingRecord.userId` exists (required), backfilled from `Card.userId`; the unique `(cardId, direction)` is replaced by `(userId, cardId, direction)`; an index `(userId, nextReviewDate)` is added; a before/after row count from a Neon-branch dry run is recorded in the spec; deployed to Neon with the code

**Given** `createCardWithSchedulingRecords`
**Then** it takes `learnerIds` and returns two records per learner, unit-tested for 1 and 3 learners; every existing caller passes `[ownerId]` until Story 12.2

**Given** the AD-14 predicates
**Then** each takes `userId` and filters on `SchedulingRecord.userId`; unit tests cover two users on one Card

**Given** `POST /api/review/grade`
**Then** it loads the record where `userId = caller` and returns `404` otherwise; `GET /api/review/queue`, `GET /api/review/learn`, the counts on `GET /api/flashcards/[id]` and `GET /api/stats` read the caller's records only
**And** the whole existing unit, API and e2e suite passes with unchanged behaviour for a single learner; test fixtures that build records set `userId`

### Story 12.2: Class Membership and Access Guards

As the builder,
I want one ownership check and one access check,
So that no route forgets who may do what.

**Acceptance Criteria:**

**Given** the schema
**Then** `ClassMember (classId, userId)` with unique `(classId, userId)` exists (in the 12.1 migration or a second additive one)

**Given** `packages/domain/access.ts`
**Then** `classAccess(userId, class, members)` and `classLearnerIds(class, members)` are pure and unit-tested

**Given** every write route on classes, folders, flashcards, cards, import and colour
**Then** it calls `requireClassOwner`: a Member gets `403`, a stranger `404`, in the standard envelope; API-tested for one route of each kind

**Given** every read route and `review/queue`, `review/learn`, `review/grade`, `flashcards/[id]`
**Then** it calls `requireClassAccess`; a Member reads, a stranger gets `404`

**Given** a Card is created by any path in a Class with Members
**Then** records are created for every learner (AD-9)

**Given** a Flashcard is moved to another Class
**Then** the move transaction drops the records of learners not in the target and creates defaults for target learners without them

**Given** a Folder, Flashcard, Class or Card delete
**Then** every learner's records go with it; `GET /api/classes/[id]` returns `memberCount` for the confirmations
**And** every membership-affecting write logs a structured line

### Story 12.3: Invitations, Share Modal and the Bell

As an Owner,
I want to invite someone by email and have them accept,
So that nobody lands in a Class they didn't ask for.

**Acceptance Criteria:**

**Given** the schema
**Then** `ClassInvitation (classId, inviterId, inviteeId, status, createdAt, respondedAt?)` exists with the partial unique `(classId, inviteeId) WHERE status = 'PENDING'`; `prisma migrate` is verified to keep it

**Given** an owned Class's "…" menu
**When** I choose **Share**
**Then** a modal lists Members (Remove), pending Invitations (Cancel) and declined ones (muted, Invite again), with an email field (UX-DR31)

**When** I invite an email
**Then** `POST /api/classes/[id]/invitations` resolves it to a user; an unknown account, my own email, a Member's or a pending one returns a field-level error; otherwise a pending Invitation appears at once

**Given** I am the invitee
**Then** the bell (UX-DR32) shows the pending count from `GET /api/invitations` and opens a panel with "{Owner} invited you to {Class} ({N} cards)" and Accept / Decline; the bell is hidden in focus mode

**When** I accept
**Then** `POST /api/invitations/[id]/accept` inserts the membership and my two records per Card (batched) in one transaction, marks it accepted, and the Class appears in my Classes; **when** I decline it is marked declined and the Owner can invite again

**Given** a non-invitee calls accept or decline
**Then** `404`; a Member calling cancel gets `403`

**Given** the Owner removes a Member
**Then** `DELETE /api/classes/[id]/members/[userId]` deletes the membership and that user's records in one transaction after the confirm "Remove {email}? Their progress in {Class} will be deleted."
**And** the bell shows nothing but Invitations; no email is sent; UI conforms to DESIGN.md (bell, Share modal) in both themes

### Story 12.4: Member Experience

As a Member,
I want to study a shared Class like my own,
So that the invitation was worth accepting.

**Acceptance Criteria:**

**Given** my Classes grid
**Then** a Shared Class tile shows "{Owner}'s" under its name, in the Owner's colour (UX-DR33); its "…" menu holds only **Leave**

**Given** I browse its Folders, Flashcards and Cards
**Then** no create, edit, move, rename, recolour, share, import or delete control renders; the header shows "{Owner}'s class"; breadcrumbs work; the counts are mine

**Given** I press Learn or run Review
**Then** my own records are graded; the Owner's and other Members' never change (API-tested with two learners)

**Given** Cultivation
**Then** Learn Flashcards and Clear Review count the Shared Class as mine

**When** I choose Leave
**Then** a confirm names the Class and says my progress in it is deleted; `POST /api/classes/[id]/members/leave` removes my membership and records in one transaction

**Given** the Owner adds a Card
**Then** it shows as new in my Learn count
**And** the Owner's delete confirmations and the cross-Class move modal carry the member-count line when N > 0 (UX-DR34)

### Story 12.5: Export, Restore and Admin with Sharing

As an admin,
I want backups and the user view to respect ownership,
So that restore never leaks or breaks another user's Class.

**Acceptance Criteria:**

**Given** `backupExportSchema`
**Then** owned Classes carry `members[]` (emails) and the user's own records; a `sharedClasses[]` list `{ name, ownerEmail }` is included; a Member's records in Shared Classes are not (AD-10)

**Given** a restore
**Then** owned Classes and the user's records are recreated; members whose emails resolve are re-attached with default records; unresolved emails and `sharedClasses` are ignored and named in the structured log

**Given** the admin user page
**Then** owned Classes show member counts and a "Member of N shared classes" line

**Given** a user is deleted (Story 7.6)
**Then** their memberships, invitations and records in Shared Classes are gone and the Classes they owned are gone for every learner — API-tested
**And** the backup round-trip test covers a Class with one Member
