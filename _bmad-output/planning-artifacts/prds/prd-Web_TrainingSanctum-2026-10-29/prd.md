---
title: Training Sanctum — Flashcards PRD
status: final
created: 2026-10-29
updated: 2026-12-28
---

# PRD: Training Sanctum — Flashcards

## 0. Document Purpose

This PRD defines the requirements for v1 of Training Sanctum's flashcards module, for the creator acting as PM, architect, and sole developer. It builds directly on the [product brief](../../briefs/brief-Web_TrainingSanctum-2026-10-29/brief.md) and its [addendum](../../briefs/brief-Web_TrainingSanctum-2026-10-29/addendum.md) — those documents are not re-litigated here, only extended into testable requirements. Features are grouped with Functional Requirements (FRs) nested under them, numbered globally (FR-1 … FR-N) for stable downstream reference. All inferences made during drafting have since been reviewed and confirmed as decisions (see §11). This PRD has its own [addendum](./addendum.md) holding worked SM-2 test fixtures referenced from FR-8 — binding, not optional reading.

## 1. Vision

Training Sanctum's flashcards module is a personal, single-user spaced-repetition tool for acquiring advanced English vocabulary, idioms, and expressions — built by its own user, a QA/Test Automation Engineer, for daily study. It pairs Anki's scheduling rigor with a native multi-field card model (term, definition, example, context, part of speech) and a modern, distraction-free, keyboard-first UI, so that capturing a new word mid-study and reviewing it later both take seconds, not friction.

It matters for two reasons that don't trade off against each other: as a daily tool, it has to survive the test every language app fails — still being open 60 days from now — by removing every piece of friction that causes abandonment. As an engineering artifact, it is the first production-grade, fully-tested application in a longer-term personal platform ("Training Sanctum"), demonstrating correct algorithmic implementation (native SM-2, not approximated), clean domain/API/UI separation, and automated test coverage across all layers.

Flashcards and spaced repetition were module 1 and shipped first (FR-1 … FR-21). Module 2, **Planner** — free-form tasks with time estimates, a Pomodoro timer that turns an estimate into a binding plan, a calendar, and background music — was added by Sprint Change 2026-11-16 as Phase 1b (§4.10, §8.1). It shares the account, the XP ledger and the Pastel Frame with flashcards and nothing else: a task never points at a Card.

## 2. Target User

### 2.1 Jobs To Be Done

- As the builder, I need a zero-paywall, zero-clutter place to log and drill advanced vocabulary/idioms I encounter day-to-day, so the moment of discovery doesn't get lost.
- I need recall testing that's honest in both directions — recognizing a word and producing it are different skills, and I need to know which one I'm actually weak on. Both directions is the default; studying only one is a deliberate opt-out (FR-18).
- I need review sessions fast and frictionless enough (keyboard-only, instant transitions) that I do them daily without the session itself becoming the reason I skip a day.
- I need to trust the tool with months of study history — lost cultivation progress or a corrupted schedule is a dealbreaker for a daily-dependency habit tool.
- As a portfolio piece, I need the finished product to demonstrate correct algorithmic implementation and testing discipline I can speak to in an interview or case study.
- I need a place to write down what I'll study or do today, say how long it should take, and have the app hold me to that number — so that "I'll just do a bit more" stops eating the evening. *(Planner, Sprint Change 2026-11-16.)*

### 2.2 Non-Users (v1)

- Other learners as a *social* audience — no public sets, discovery, comments or collaborative editing. Other people hold their own accounts; an owner may invite a registered user into one of their Classes to **study** it (§4.11, Sprint Change 2026-11-17), and an admin can see and manage all accounts (FR-21). The admin sees users' study content; users should be told so at registration.
- Learners wanting gamified/social study modes (Quizlet-style Test mode, Match game) — explicitly not this product's model.

### 2.3 Key User Journeys

*Single-operator product — journeys are lighter-weight JTBD restatements rather than full multi-actor narratives, per the product's scope.*

- **UJ-1. Logging a word in under 5 seconds.** The user, mid-conversation or mid-reading, hits a word worth keeping. They open the app, hit "Add card" (from a Flashcard, or the quick-add shortcut, which remembers the last Flashcard used), type it with the structured fields, and it's saved to the right Flashcard before they lose their train of thought. *(realizes FR-3, FR-5)*

- **UJ-2. The daily review session.** Each day, the user opens the app to a single focused review screen — no nav, no sidebar, no realm badge competing for attention. They flip through due cards of learned Cards in both directions (studied directions, FR-18), grading recall with one keystroke per card (Space to flip, 1–4/J/K/L/; to grade), until the due queue is empty, which completes the day's Clear Review quest (FR-19). They then tick the quest to claim its XP. New Cards never appear here until they are learned in a Flashcard's Learn session (UJ-4). *(realizes FR-9, FR-11)*

- **UJ-3. Bulk import after a study binge.** The user has accumulated 30 new words in a notes app over a week. They open the target Flashcard, choose "Add cards → Import", and paste the list or upload a CSV; the system parses term/definition pairs (and optional extra fields) into the same row editor as manual entry, flagging malformed lines and duplicates. They fix two typos, press Save, and the cards land in that Flashcard in one pass, instead of 30 manual entries. *(realizes FR-6, FR-7)*

- **UJ-4. Learning a Flashcard.** The user opens a Flashcard and flips through its Cards in the viewer (← → to move, Space or click to flip) to get familiar with them, with no grading and no effect on scheduling. When ready, they press "Learn": each Unlearned Card is shown in both directions (studied directions, FR-18) and graded Again/Hard/Good/Easy. From then on those Cards come back on their own in the daily Review (UJ-2). *(realizes FR-16, FR-17)*

- **UJ-5. Planning and running a study evening.** On Sunday evening the user opens Planner → Calendar for the week, drops "Read chapter 3 · 90 min" on Tuesday 19:00 and "Mock test" on Thursday 20:00, and sees the two blocks sit without overlap. On Tuesday they open the task at 19:40, press Start; the block slides to 19:40, the music starts, and three 25-minute focus sessions run with breaks between, the breaks counted inside the 90 minutes. After the last one the app asks "Done?". They aren't, press "+1 session" once, finish, mark it done, and earn the task's XP. *(realizes FR-22 … FR-26; Sprint Change 2026-11-16)*

## 3. Glossary

- **Card** — The shared content unit: `term`, `definition`, `example_sentence`, `context` (collocation/usage), `part_of_speech`. One Card produces two Scheduling Records.
- **Recall Direction** — Which way a Card is being tested: *Term → Definition* (recognition/passive) or *Definition → Term* (production/active). Each direction is scheduled independently. The user's **study directions** setting (FR-18) decides which directions are studied: both (default), or only one. A direction that is turned off keeps its Scheduling Record unchanged and appears nowhere until it is turned back on.
- **Scheduling Record** — The SM-2 state for one Card in one Recall Direction: `interval`, `repetitions`, `ease_factor` (EF), `next_review_date`. A Card always has exactly two.
- **Ease Factor (EF)** — SM-2's per-item difficulty multiplier. Starts at 2.5, floor of 1.3.
- **Grade** — The recall-quality rating the user gives after revealing a card: Again / Hard / Good / Easy, mapped to SM-2 quality values 1 / 3 / 4 / 5 respectively.
- **Learned / unlearned direction** — A Scheduling Record is **learned** once it has received its first Grade (`firstGradedAt` set) and **unlearned** until then. Unlearned records of studied directions are introduced only through Learn (FR-17), never through Review; a learned record of a studied direction enters Review on its due date. A record that failed back to `repetitions = 0` via "Again" (FR-8) stays learned. *(Sprint Change 2026-11-13b: per-direction, replacing the per-Card rule.)*
- **Unlearned Card** — A Card with at least one unlearned record in a studied direction. A Card is **learned** when every studied direction is learned. Used for counts ("12 new") and Stats (FR-15). *(Replaces "New Card", Sprint Change 2026-11-13.)*
- **Class** — The top-level, user-defined container (e.g. "IELTS", "Business English"). A Class holds Folders; it never holds Flashcards or Cards directly. Every Class has exactly one built-in "Unsorted" Folder.
- **Folder** — A user-defined grouping of Flashcards inside exactly one Class. Folders do not nest: the hierarchy is fixed at four levels, Class → Folder → Flashcard → Card.
- **Flashcard** — A named set of Cards (the brief's "collections/sets") inside exactly one Folder. A Flashcard has only a name, unique within its Folder (case-insensitive). It can be created, renamed, deleted, and moved to any Folder.
- **Unsorted Folder** — The built-in Folder every Class gets on creation. It cannot be renamed or deleted, and it receives Flashcards when another Folder in the same Class is deleted with "move flashcards".
- **Review Session** — A single sitting in which the user grades one or more due Scheduling Records of learned Cards; clearing the whole due queue completes the day's Clear Review quest (FR-19).
- **Learn Session** — A graded sitting scoped to one Flashcard that introduces its Unlearned Cards, then continues with that Flashcard's due records (FR-17). Its Grades use the same SM-2 write path and count toward the Learn Flashcards quest (FR-19).
- **Due Queue** — The set of learned Scheduling Records (not Cards) in studied directions whose `next_review_date` has arrived, pulled per-direction.
- **Cultivation Realm / Stage** — The user's rank on a fixed 90-level ladder (Ngưng Khí · Tầng 1 … Đạp Thiên Cảnh), grouped into four Bộ, derived only from total XP (FR-12). Replaces the Streak (Sprint Change 2026-11-14).
- **XP** — Points gained by claiming Daily Quests and lost through missed-quest penalties. It never goes below 0.
- **Daily Quest** — One of the two targets for a local calendar day (Learn Flashcards, Clear Review), sized by the user's Bộ at the start of that day (FR-19). Days use the same local-timezone basis as `next_review_date`.
- **Task** — A free-form item of work the user plans: title, Task Category, a local day, an optional start time, an estimate in minutes, an optional note, and a status (open, done). A Task never references a Card, Flashcard, Folder or Class. *(Planner, Sprint Change 2026-11-16.)*
- **Task Category** — A user-defined label with one of the five tint colours, chosen when creating a Task. Carries the default background music (FR-26).
- **Estimate** — The Task's budget in minutes. It is what the user typed; it is never changed by the app.
- **Pomodoro Plan** — The ordered list of focus and break sessions derived from a Task's remaining estimate and the user's Pomodoro settings (FR-23). Computed, never stored.
- **Focus Session / Break** — One timed block of the plan. The actual minutes of both are logged against the Task and count against its estimate; only a Focus Session earns XP.
- **Overrun Session** — A Focus Session added after the plan ended, at the user's request, at most twice per Task (FR-24).
- **Unscheduled Task** — A Task with a day but no start time; shown in the calendar's unscheduled tray, not on the grid.
- **Repeating Task** — A Task with a repeat rule. Each day the rule names gets its own ordinary Task (an **occurrence**), with its own status, logged minutes and XP. *(Sprint Change 2026-12-28.)*
- **Overdue Task** — An open Task whose day is before today. An occurrence of a Repeating Task is never overdue.
- **Owner** — The user who created a Class (`Class.userId`). Only the Owner changes its content, colour, Folders, Flashcards and Cards, and only the Owner invites or removes Members. *(Sprint Change 2026-11-17.)*
- **Member** — A user who accepted an Invitation to a Class. A Member studies the Class — viewer, Learn, Review — and can leave it; nothing else.
- **Learner** — The Owner or a Member of a Class. Every Learner has their own two Scheduling Records per Card in that Class.
- **Invitation** — The Owner's offer of membership to a registered user, shown in the invitee's bell; pending until accepted, declined or cancelled. Never expires. One pending Invitation per user per Class.
- **Shared Class** — A Class seen by a Member; labelled with its Owner, read-only in content.

## 4. Features

### 4.1 Account & Session

**Description:** Email+password authentication with two roles, `user` and `admin`, that isolates each account's data from the other users. v1 has no OAuth/social login and no invite flow. The `admin` role is assigned only by server-side seed (an environment variable), never through the UI. *(Roles added by Sprint Change 2026-11-14d.)*

#### FR-1: User authentication

A user can create an account and log in/out with email and password.

**Consequences (testable):**
- Unauthenticated requests to any class/folder/flashcard/card/review endpoint are rejected.
- All persisted data (Classes, Folders, Flashcards, Cards, Scheduling Records, cultivation history) is scoped to a `user_id`.
- Every user has a `role` (`user` by default). Admin routes (`/api/admin/**`) return `403` to a non-admin.
- A disabled account cannot log in, and its existing sessions are revoked at once (FR-21).

#### FR-2: Session persistence

A logged-in user stays authenticated across browser sessions until explicit logout or expiry.

**Consequences (testable):**
- Closing and reopening the browser does not require re-login within the session lifetime.
- Exact session lifetime/expiry duration is deferred to the architecture phase (see §10 Open Questions), not fixed in this PRD.
- Concurrent sessions from more than one browser/device under the same account are permitted but not actively reconciled: last-write-wins on a Scheduling Record update is acceptable behavior for v1; no locking or conflict UI is required.

---

### 4.2 Card Management

**Description:** Structured card creation/editing with the five fixed fields, no template setup required — the core gap the brief identifies versus Anki. Realizes UJ-1.

#### FR-3: Create and edit cards

A user can create and edit a Card with fields: Term, Definition, Example Sentence, Context/Collocation, Part of Speech. Term and Definition are required; the other three are optional.

Cards are created from inside a Flashcard. "Add cards" in a Flashcard offers two modes: **Manual** (a Quizlet-style editor of term/definition rows, one Card per row, with the optional fields expandable per row) and **Import** (FR-6/FR-7). Both modes create Cards in that Flashcard.

**Consequences (testable):**
- Every Card belongs to exactly one Flashcard at all times; there is no way to create a Card without a target Flashcard.
- Manual mode can save several Cards in one action; each row is validated independently and invalid rows are reported per row.
- Saving a Card with only Term + Definition succeeds.
- Saving a Card with Term or Definition empty is rejected with a field-level error.
- Special characters (IPA symbols, accented characters, non-Latin scripts) are accepted and rendered correctly in all five fields. "Special character support" means full Unicode input/display, not a dedicated IPA/phonetic symbol picker UI.

#### FR-4: Delete a card

A user can delete a Card, which removes both its Scheduling Records.

**Consequences (testable):**
- Deleting a Card removes it and both directions' review history from the due queue immediately.

---

### 4.3 Organization

**Description:** A fixed four-level hierarchy — Class → Folder → Flashcard → Card — so cards can be organized by course/goal, then by topic/source, then into named sets, without the overhead of per-card template configuration.

#### FR-5: Class, Folder & Flashcard CRUD

A user can create, rename, and delete Classes; create, rename, and delete Folders inside a Class; create, rename, and delete Flashcards inside a Folder; and move a Flashcard to any other Folder (in the same or a different Class). Every Card is in exactly one Flashcard, every Flashcard is in exactly one Folder, and every Folder is in exactly one Class. A Flashcard's name is unique within its Folder (case-insensitive).

**Consequences (testable):**
- Creating a Class also creates its "Unsorted" Folder. The Unsorted Folder cannot be renamed or deleted.
- Deleting a Folder prompts for how to handle its Flashcards: move them to the same Class's Unsorted Folder (default), or delete them, with their Cards, along with the Folder. Flashcards and Cards are never silently orphaned or silently deleted.
- Deleting a Flashcard requires a confirmation that names the Flashcard and its Card count; deleting removes its Cards and their Scheduling Records.
- Deleting a Class prompts for how to handle its Folders: move all of them to another existing Class (default when another Class exists), or delete the Class with all its Folders and their Flashcards and Cards. On move, the deleted Class's Unsorted Flashcards merge into the target Class's Unsorted Folder (a Flashcard name that clashes inside that Folder gets a " (2)" suffix); its other Folders keep their names (a name clash in the target Class gets a " (2)" suffix). Deleting everything requires typing the Class name to confirm.
- Folder delete, Flashcard delete and Class delete each complete atomically — no partial moves or partial deletes.
- Each Class has one of five colours (lavender, sky, mint, butter, rose). A new Class takes the next colour in order, the user can change it at any time, and the Class's Folders and Flashcards show it. The colour is part of export and restore (FR-13, FR-14). *(Sprint Change 2026-11-14b.)*
- The hierarchy is fixed: a Folder cannot contain Folders or Cards directly, a Flashcard cannot contain Flashcards, and a Class cannot contain Classes, Flashcards or Cards directly (see §5 Non-Goals).
- A Class, its Folders, Flashcards and Cards are changed only by its Owner. A Member's requests to create, edit, move, rename, recolour, share or delete anything in it are refused (`403`). *(Sprint Change 2026-11-17.)*

---

### 4.4 Import

**Description:** Fast bulk entry via paste or file import, so vocabulary captured elsewhere doesn't require manual re-entry. Import is the second mode of a Flashcard's "Add cards" action (see FR-3), not a separate top-level screen: the target Flashcard is always the Flashcard it was opened from. Import never writes straight to the database: parsed rows first open in the same row editor Manual mode uses (the **import review editor**), where the user can fix, edit or remove rows before pressing Save. Only Save persists Cards. Realizes UJ-3.

#### FR-6: Paste import

A user can paste line-delimited term/definition pairs (configurable delimiter, chosen per-import via a control shown at paste time, e.g. tab or `—`) into a text box. "Preview" parses them straight into the import review editor (no column-mapping step for paste); Save creates the Cards.

**Consequences (testable):**
- Preview shows every parsed line as an editable row, labelled with its source line number; nothing is persisted until Save.
- A pasted block of N valid lines, saved without edits, creates N Cards (each with two fresh Scheduling Records) in under 5 seconds of system time. The budget is the Preview step (click → editor shown) plus the Save step (click → Cards persisted and visible in the Flashcard); the time the user spends editing rows is excluded.
- Malformed lines appear in the editor as rows with an inline reason (e.g. "No delimiter found") so the user can fix them; a row still invalid at Save is not created and is reported (line number + reason), without discarding the valid rows in the same batch.
- A line whose Term exactly matches (case-insensitive, whitespace-trimmed) an existing Card's Term in the target Flashcard is flagged in the editor as a duplicate that will be skipped. Editing its Term clears the flag. Duplicate detection runs again at Save; a row still duplicate then is skipped and reported, never silently creating a second Card.
- The user can remove any row from the editor before Save; removed rows are neither created nor reported.
- After Save, a results view shows exactly three groups: Created (N), Duplicates skipped (N), Errors (N, with line number + reason).

#### FR-7: CSV/Excel import

A user can upload a CSV or Excel file, map its columns to the five Card fields, and review the mapped rows in the import review editor before saving.

**Consequences (testable):**
- A column-mapping step is shown first, so field order doesn't need to match exactly; mapped rows then open in the import review editor, labelled with their source row number.
- Invalid rows show their reason inline and can be fixed; rows still invalid at Save are reported and the valid ones still commit.
- The same duplicate rule, flagging, re-check at Save, row removal, 5-second system-time budget and three-group results view as FR-6 apply.

**Out of Scope:** Round-trip export back to CSV is not required for FR-7 itself — see FR-13 (backup/export) for that concern.

---

### 4.5 Spaced Repetition Engine

**Description:** The native SM-2 scheduling core — the product's algorithmic and portfolio centerpiece. Each Card's two Scheduling Records are updated independently per the addendum's data model. `[NOTE FOR PM: this feature carries the heaviest test-coverage expectation in the whole product per the brief's portfolio goals — flag for architecture/QA planning accordingly.]`

#### FR-8: SM-2 scheduling per direction

The system computes the next `interval`, `repetitions`, and `ease_factor` for a Scheduling Record from its current state and the Grade submitted, using the **classical SM-2 algorithm** (SuperMemo's 1987 formula — not an Anki-style variant), independently for each of a Card's two Recall Directions.

**Algorithm specification (binding, not illustrative):**

For a passing Grade (quality `q` ∈ {3, 4, 5} — Hard/Good/Easy):
- `repetitions += 1`
- New `ease_factor`: `EF' = EF + (0.1 − (5−q) × (0.08 + (5−q) × 0.02))`, floored at 1.3.
- New `interval`, based on `repetitions` *before* this increment:
  - 1st repetition: `interval = 1` day
  - 2nd repetition: `interval = 6` days
  - 3rd+ repetition: `interval = round(previous_interval × EF)` — using the **previous** EF (before this update), per classical SM-2.

For the failing Grade (quality 1 — Again):
- `repetitions = 0`, `interval` resets to the learning-phase Step 1 (1 day).
- `ease_factor` is **not** changed by an Again grade (classical SM-2 only updates EF on a pass); it remains at its last value, still subject to the 1.3 floor.

**Important, explicit implication of this being classical (not Anki-style) SM-2:** Hard, Good, and Easy all produce the **same next interval** in the session they're graded in (steps 1/2, or `previous_interval × previous_EF` at 3+ repetitions) — they differ only in the *resulting* `ease_factor`, which changes the interval calculated at the *next* review, not this one. A UI affordance that implies "Hard" immediately shortens the next interval would misrepresent this algorithm and must not be built. Two fully worked grade-sequence examples are in `addendum.md` — treat them as binding unit-test fixtures, not illustration.

**Consequences (testable):**
- New Scheduling Record defaults: `ease_factor = 2.5`, `repetitions = 0`.
- Learning-phase intervals for a new/reset item: Step 1 = 1 day, Step 2 = 6 days, before graduating to EF-driven intervals at the 3rd repetition.
- Grade "Again" (quality 1) resets `repetitions` to 0 and restarts the learning steps; it does **not** change `ease_factor` at all (not just "doesn't reduce below floor" — classical SM-2 skips the EF update entirely on a fail).
- `ease_factor` never drops below 1.3 regardless of how many low grades are submitted consecutively.
- At the same `repetitions` count entering a review, Hard/Good/Easy produce an identical next `interval`; they diverge only in the `ease_factor` carried into the following review. This must match the worked examples in `addendum.md` exactly in unit tests.
- Grading one direction of a Card (e.g. Term→Definition) does not alter the other direction's Scheduling Record.
- Grade-to-quality mapping is fixed: Again=1, Hard=3, Good=4, Easy=5.

---

### 4.6 Review Session

**Description:** The daily-use surface — keyboard-first, distraction-free, fast enough under rapid repeated input that the UI is never the bottleneck. Realizes UJ-2.

#### FR-9: Due-queue review

The system presents due Scheduling Records of learned Cards (pulled per-direction, not per-card) one at a time: prompt side first, then flip, then Grade capture.

**Consequences (testable):**
- A Card with both studied directions due in the same session appears as two separate queue entries, gradable independently and in any order.
- An unlearned Scheduling Record (Glossary) never appears in the Review queue, even when its `next_review_date` has arrived; neither does any record of a direction the user does not study (FR-18).
- The default session pulls due entries from all Classes the user owns or is a Member of (§4.11, Sprint Change 2026-11-17). A user can also start a session scoped to one Class ("Review this class") or one Folder ("Review this folder"); a scoped session pulls only that scope's due entries and otherwise follows every rule in FR-9 and FR-11. A Flashcard's graded entry point is Learn (FR-17), not a scoped review. Clearing a scoped session does not complete the Clear Review quest unless the whole due queue is empty (FR-19).
- Within the due queue, entries are ordered oldest-due-first (by `next_review_date` ascending); this is the only ordering guarantee required for v1 — no randomization or direction-interleaving rule is required.
- Flip and grade actions are fully keyboard-operable: Space or a click/tap flips the card either way; 1–4 or J/K/L/; submit a Grade, available once the answer has been shown. No action in the review loop requires the mouse.
- Grading a card and advancing to the next renders with no perceptible lag under rapid sequential key presses. "Instantaneous" is the standard for architecture: sub-100ms perceived transition latency.

#### FR-10: Daily batch cap — removed (Sprint Change 2026-11-13)

Superseded by Learn (FR-17). New Cards no longer enter the Review queue automatically — the user introduces them deliberately, one Flashcard at a time — so a daily cap has nothing to limit. The FR number is retired, not reused.

#### FR-11: Focus mode

During an active Review Session, navigation, sidebar, realm badge, and other non-essential chrome are hidden; only the card and recall controls are visible.

**Consequences (testable):**
- Entering review hides all chrome identified above; exiting review (queue cleared or user exits) restores normal navigation.

### 4.6b Flashcard Study

**Description:** Studying one Flashcard before its Cards enter daily review. Realizes UJ-4. Added by Sprint Change 2026-11-13.

#### FR-16: Flashcard card viewer

The Flashcard page shows a card viewer above its Cards list, presenting the Flashcard's Cards one at a time, Term side first — or Definition side first when the user studies only Definition → Term (FR-18).

**Consequences (testable):**
- The viewer includes every Card in the Flashcard, whatever its scheduling state, in the same order as the Cards list.
- Space or a click/tap flips the card either way. ← and → (buttons and arrow keys) move to the previous or next Card, which shows Term side first. A mono "X / N" counter shows the position. ← is disabled on the first Card and → on the last; there is no wrap-around, shuffle or autoplay.
- Keys are ignored while focus is in a text field or a panel or modal is open. Space never scrolls the page.
- Viewing never changes any Scheduling Record; only a Grade does (FR-8).
- An empty Flashcard shows its existing empty state, and the viewer is not rendered.

#### FR-17: Learn session

A "Learn" button directly below the viewer starts a Learn Session for that Flashcard, using the same session screen, keyboard rules, grade write path and focus mode as Review (FR-9, FR-11).

**Consequences (testable):**
- The session first presents the Flashcard's unlearned records in studied directions (FR-18) — Cards in creation order, each Card's studied directions together, Term → Definition first — then continues with the Flashcard's learned, due records in studied directions, oldest-due-first.
- The first Grade of a Scheduling Record marks it as learned; from its next due date it appears in Review, whether or not the Card's other direction has been graded.
- After the session ends, "Study all cards again" runs every Card in studied directions as unsaved practice: same keys and Again repeats, no Grade is persisted. *(Recorded from Story 4.8b.)*
- Learn grades count toward the Learn Flashcards quest (FR-19): a Flashcard counts once its last unlearned record in studied directions is first-graded.
- Within a Learn session, an entry graded Again goes back to the end of the session queue and is shown again until it is graded Hard, Good or Easy. Only the first Grade of the entry in that session is persisted (it sets the SM-2 schedule, e.g. Again → due tomorrow); the in-session repeats are practice and are never sent to the grade route. *(Decision 2026-11-13, Quizlet-style "repeat until correct"; classical SM-2 scheduling is unchanged.)*
- When nothing is left, the session shows a calm completion line and a way back to the Flashcard. Never confetti or cheer copy (§7).
- The button label shows what is waiting, e.g. "Learn · 12 new · 3 due"; with nothing waiting it reads "Learn" and opens the completion state.
- A Member's Learn session in a Shared Class grades the Member's own records; the Owner's and other Members' are untouched (FR-28, Sprint Change 2026-11-17).

#### FR-18: Study directions setting

A user chooses, in Settings, which Recall Directions they study: **Both** (default), **Term → Definition only**, or **Definition → Term only**. The setting is per account and applies to Learn, Review, the Learn practice run and the card viewer. *(Added by Sprint Change 2026-11-13b.)*

**Consequences (testable):**
- New accounts default to Both; existing accounts are migrated to Both, so nothing changes until the user picks otherwise.
- With one direction studied, Learn and Review never show the other direction's records, and the Learn counts ("N new · M due") count only studied directions.
- Turning a direction off never changes its Scheduling Records; turning it back on makes its unlearned records appear in Learn and its learned, due records appear in Review (possibly many at once).
- The card viewer (FR-16) and the Learn practice run show the prompt side of the studied direction first: Definition first when only Definition → Term is studied, otherwise Term first.
- Changing the setting takes effect on the next queue load; a session already running keeps its snapshot.

---

### 4.7 Progress & Cultivation

**Description:** Visible progress tracking that reinforces the daily habit the product depends on, without becoming a vanity metric that distorts study behavior (see counter-metric SM-C1). The day-count streak is replaced by a tu-tiên cultivation progression: daily quests award XP, and XP sets the user's realm. *(Sprint Change 2026-11-14.)*

#### FR-12: Cultivation progression

The system keeps a total XP per user and derives the user's Cultivation Realm and Stage from it using the fixed ladder (addendum: Cultivation realm ladder). The realm and XP progress toward the next stage are shown outside active review (not during, per FR-11).

**Consequences (testable):**
- XP changes only when a Daily Quest is claimed (+ its XP), when a past day is settled (−2 × the XP of each unclaimed quest; FR-19), when a Focus Session completes, or when a Task is marked done (FR-22, FR-23). Planner XP is passive: there is no Planner quest and no penalty. Per event, by the user's Bộ (Nhất / Nhị / Tam / Tứ): Focus Session **1 / 2 / 4 / 4** XP, Task done **5 / 10 / 20 / 20** XP — one tenth and one half of that Bộ's quest XP (addendum: Planner XP table). *(Sprint Change 2026-11-16.)*
- XP is floored at 0. The realm is always recomputed from XP, so a penalty can move the user down by stages or realms; the lowest level is Ngưng Khí · Tầng 1.
- The ladder has four Bộ and 90 levels. Major realms have four stages (Sơ kỳ, Trung kỳ, Hậu kỳ, Đại viên mãn); Ngưng Khí has Tầng 1–15, Thiên Nhân Ngũ Suy has five suy, Không Kiếp has Đại Tôn, Kim Tôn, Thiên Tôn and Đại Thiên Tôn, and Đạp Thiên Kiều has nine bridges.
- Đạp Thiên Cảnh is the final level. XP keeps adding up past it.
- Quest days and settlement use the same `User.timezone` local-day basis as `next_review_date` (FR-8/FR-9). Work done just before local midnight and just after is attributed against the same clock as due dates.
- Realm names are shown in Vietnamese. Other copy follows the app's language.

#### FR-19: Daily Quests

Each local day, the user has two quests, sized by their Bộ at the start of that day (addendum: Daily quest table):
- **Learn Flashcards:** fully learn 1 (Nhất Bộ), 2 (Nhị Bộ), 3 (Tam Bộ) or 4 (Tứ Bộ) Flashcards. A Flashcard counts on the day its last unlearned record in studied directions gets its first Grade (FR-17).
- **Clear Review:** grade at least one learned record that day and leave the due queue (all Classes) empty.

XP per quest is 10 in Nhất Bộ, 20 in Nhị Bộ and 40 in Tam Bộ and Tứ Bộ. *(Added by Sprint Change 2026-11-14.)*

**Consequences (testable):**
- A quest's checkbox unlocks only when its condition is met that day. The user ticks it to claim its XP; the server re-checks the condition. A claim is final and happens at most once per quest per day.
- A quest whose work does not exist that day (nothing due at the start of the day; no Flashcard with unlearned records) is shown as skipped and is neither rewarded nor penalized. When fewer Flashcards have unlearned records than the target, the target is the number available.
- When a day ends, every quest on it that was neither claimed nor skipped costs 2 × its XP, even if its work was done but not ticked. This includes days the user never opened the app. Days are settled in order the next time the user opens the app; no scheduled job runs.
- No penalty is charged for days before cultivation started for the user, or for days between an export and its restore (FR-14).
- No quest or XP rule reads grade values (SM-C1).
- No vacation pause or streak-freeze equivalent ships in v1.
- Both quests cover every Class the user learns, owned or shared (§4.11): a Flashcard in a Shared Class counts for a Member once the Member's own records are learned, and the Member's due queue includes it. *(Sprint Change 2026-11-17.)*

#### FR-13: Data export/backup

An **admin** can export the full Card + Scheduling Record + cultivation history (XP, quest days, XP events) of **one selected user** to a portable format (e.g. JSON) on demand. A non-admin user has no export control and cannot call the route. *(Admin-only by Sprint Change 2026-11-14d.)*

**Consequences (testable):**
- Export completes and produces a file containing every Class, every Folder, every Flashcard (with its Folder), every Card (with its Flashcard), both Scheduling Records per Card, and the cultivation history, sufficient to reconstruct state.
- The export includes each Scheduling Record's `firstGradedAt`, so a restore (FR-14) preserves which Cards are learned versus unlearned.
- The export includes the user's study-directions setting (FR-18).
- The export includes the user's Planner data: Categories, Tasks, repeat rules, Pomodoro sessions and settings (Sprint Change 2026-11-16, 2026-12-28); FR-14 restores it.
- The export covers the Classes the user **owns** (content, the user's Scheduling Records, Member emails) and lists the Shared Classes they are a Member of by name and Owner email only; a Member's Scheduling Records in a Shared Class are not exported. *(Sprint Change 2026-11-17.)*

**Feature-specific NFRs:**
- Data durability for Cards, Scheduling Records, and cultivation history is treated as a hard non-functional requirement, not best-effort — this is addressed system-wide in §6 Cross-Cutting NFRs, since a daily-dependency tool losing history is a stated dealbreaker risk in the brief.

#### FR-14: Restore from backup

An **admin** can import a previously-exported FR-13 JSON file **into one selected user's account** to fully reconstruct that user's data, including both Scheduling Records per Card (interval, repetitions, ease_factor, next_review_date) and cultivation history — not just the five Card content fields.

**Consequences (testable):**
- Restoring a valid FR-13 export recreates the same Class → Folder → Flashcard structure and every Card in its original Flashcard, with both of its Scheduling Records in exactly the state captured at export time (same interval/repetitions/ease_factor/next_review_date), and restores the cultivation history.
- After a restore, every day up to yesterday counts as settled, so no penalty is charged for days between the export and the restore (FR-19).
- Restoring into an account that already has data requires explicit confirmation, naming the target user, before proceeding (default: restore replaces existing data; the system does not silently merge or silently overwrite without confirmation).
- This closes the loop the brief's durability dealbreaker requires: an export with no restore path is not a backup, so FR-13 and FR-14 ship together in Phase 1 MVP.
- Restore recreates the owned Classes and the user's records, re-attaches Members whose accounts still exist (with fresh default records), and ignores the shared-Classes list. *(Sprint Change 2026-11-17.)*

#### FR-15: Progress & stats view

A user can view a basic stats screen, outside of active review (per FR-11), showing: current realm and stage, total XP, XP progress to the next stage, XP history over time, today's Daily Quests (FR-19), total Cards (learned / unlearned, per the studied directions — FR-18), and a simple visualization of the SM-2 retention curve (e.g. distribution of Scheduling Records by current `interval` length, or review-outcome history over time) per Recall Direction.

**Consequences (testable):**
- The stats view is reachable from normal (non-review) navigation and reflects the latest graded state without requiring a page reload tied to a specific review session.
- The view makes SM-4 (observable, correct SM-2 retention curve) checkable by the user directly in the product, not just inferable from raw data — this is the minimum needed to make that success metric falsifiable by the shipped product itself.

### 4.8 Navigation

**Description:** *Removed by Sprint Change 2026-11-14c: the only requirement here, FR-20, was dropped.*

#### FR-20: Quick search — REMOVED

Dropped by Sprint Change 2026-11-14c. The number is not reused.

### 4.9 Administration

**Description:** One admin role manages the other accounts. *(Added by Sprint Change 2026-11-14d.)*

#### FR-21: Admin user management

An admin has an **Admin** item in the menu, in addition to every feature a normal user has.

**Consequences (testable):**
- The user list shows each user's email, creation date, status (active or disabled), realm, level and XP.
- A user page, **read-only**, shows that user's full data as the FR-13 export payload: Class → Folder → Flashcard → Card tree, Scheduling Records and cultivation. The admin cannot edit Cards, grade, or claim quests for the user, and cannot read any password.
- From the user page the admin can export (FR-13) and restore (FR-14), disable or enable the account, reset the password, and delete the user.
- Disabling revokes the user's sessions and blocks login until the account is enabled again.
- Resetting a password sets a new password of at least 8 characters, stored hashed like at registration, and revokes the user's sessions. Forcing a change at next login is not required.
- Deleting a user removes the account and all of its data in one transaction, and needs the admin to retype the user's email to confirm.
- An admin cannot disable or delete themselves, and the system never ends up with zero admins.
- Admin accounts exist only through the `ADMIN_EMAILS` seed; no screen or route changes a role.

### 4.10 Planner

**Description:** Module 2. Free-form tasks per local day, a Pomodoro timer that holds the user to the task's estimate, a time-grid calendar, and background music. Reached from one **Planner** item in the Main nav, with Tasks, Calendar and Pomodoro as segments of that page. Realizes UJ-5. *(Added by Sprint Change 2026-11-16; design decisions recorded in `_bmad-output/forge/planner-module-todo-pomodoro-calendar/forged-idea.md`.)*

#### FR-22: Task categories and tasks

A user can create, rename, recolour and delete Task Categories, and create, edit, complete, reopen and delete Tasks. A Task has a title, one Category, a local day, an optional start time, and an estimate in whole minutes. It can carry a note of what to do. It can repeat. *(Sprint Change 2026-12-28.)*

**Consequences (testable):**
- Title, Category, day and estimate (≥ 5 minutes) are required; start time is optional.
- The note is optional, at most 2000 characters, keeps its line breaks and is shown in full on the Task's card; a blank one is no note. A Repeating Task's occurrences start with the rule's note, and editing it follows the same scope question as any other field.
- Deleting a Category asks what to do with its Tasks: move them to another Category (default when one exists) or delete them with their sessions. Atomic.
- The Tasks segment shows one local day at a time (today by default), its Tasks in order, each with Category colour, estimate and logged minutes, and a mono "actual / estimate".
- Open Tasks on past days are **overdue**, except occurrences of a Repeating Task. The Tasks segment shows "N overdue" and one action, "Move all to today", which sets each overdue Task's day to today (start time kept if set). Nothing moves on its own, ever.
- Marking a Task done writes one XP event (FR-12); reopening it does not take the XP back, and marking it done again never awards again.
- A Task belongs to the local day of its start time even when its plan runs past midnight (`User.timezone`, FR-12).
- A Task can repeat: daily; weekly on its weekday; monthly on its nth weekday, or on the last one; annually on its date; every weekday (Monday to Friday); or **Custom**: every N days, weeks (on chosen weekdays), months (by date, nth or last weekday) or years, ending never, on a date, or after a number of occurrences. The first occurrence is always the Task's own day. A date a month or year does not have (the 31st, 29 February) is skipped. *(Sprint Change 2026-12-28.)*
- Every occurrence shows on its day in Tasks and Calendar, past or future. A missed one stays on its day, is never counted as overdue and never moved by "Move all to today".
- Editing or deleting an occurrence asks for its scope: **this task**, or **this and following tasks**. Earlier occurrences never change, and a later one that is done or has logged minutes is never deleted. Moving, reordering or completing an occurrence affects only that one.

#### FR-23: Pomodoro plan and timer

From a Task the user starts a Pomodoro. The app builds a **Pomodoro Plan** from the Task's remaining estimate (`max(estimate − logged minutes, 0)`) and the user's settings (focus length, short break, long break, long break every N; defaults 25 / 5 / 15 / 4): focus, break, focus, break until the minutes are used up, the last session cut to what is left, so the plan is exactly as long as the remainder. 90 min → 25 · 5 · 25 · 5 · 25 · 5.

**Consequences (testable):**
- The plan is a pure function of (remaining minutes, settings) and is unit-tested at 0, under one session, exact multiples, remainders, and the long-break boundary.
- Starting a session records its start on the server; the display is derived from it. Reloading, switching device, or sleeping the laptop never resets or drifts the timer. A session already past its end when the client reconnects counts as completed for its planned length.
- A user has at most one running session at a time; starting another is refused.
- Each completed Focus Session is logged against the Task (planned and actual minutes) and writes one XP event (FR-12). Breaks are logged and count against the estimate, but earn nothing.
- The user can stop a session early; the minutes elapsed are logged, the plan does not continue on its own.
- When the plan's last session ends the timer stops and asks **"Done?"**.

#### FR-24: Overrun and completion

**Consequences (testable):**
- "Done" marks the Task done (FR-22). "Not yet" offers **"+1 session"**: one more focus session of the full focus length. It can be taken at most **twice per Task**, over the Task's whole life, not per day. After that only "Not yet" remains and the user must edit the estimate to continue.
- The estimate is never changed by the app; logged minutes above it are the Task's **overrun**, shown on the Task and in the day's summary.
- A Task restarted on a later day plans from its remaining minutes; if none remain, only the unused overrun sessions are offered.

#### FR-25: Calendar

The Calendar segment shows the week as a time grid, with a day view below 640px.

**Consequences (testable):**
- A Task with a start time is a block whose length is its **estimate, breaks included** (90 min estimate → 90 min block), longer only once sessions have gone past it, so overlaps mean real conflicts. Tasks without a start time sit in an **unscheduled tray** for their day.
- When a Pomodoro starts, the block moves to the actual start time; when a session is added, it lengthens. The planned time is not kept.
- Overlapping blocks are drawn as a conflict and left alone: nothing is pushed, nothing is blocked.
- A block can be dragged to another time or day, and a tray Task onto the grid; both set the Task's day and start time. Done Tasks stay on the grid, muted.

#### FR-26: Background music

Music plays during Focus Sessions from one catalogue, **Jamendo** (Creative Commons, free `client_id`), chosen per Category with an optional override per Task.

**Consequences (testable):**
- A Category can hold one track or none; a Task can override it. The last choice is remembered.
- The user can also choose or change the track from the Pomodoro screen itself; a track picked there is saved as the Task's override and used by that Task's later sessions. *(Sprint Change 2026-11-18.)*
- Music fades in at the start of a Focus Session and out at its end; it is silent during Breaks. Volume and pause are the user's.
- The current track's title, artist and licence are shown while it plays (attribution is a condition of the licence).
- If Jamendo is unreachable the timer runs without music and says so once; the plan and logging are unaffected.
- No other source ships in v1; the catalogue is behind one adapter so another can be added later.

### 4.11 Shared Classes

**Description:** An Owner invites registered users into a Class so they can study it. Members get their own schedule on every Card; the Owner keeps sole control of the content. *(Added by Sprint Change 2026-11-17.)*

#### FR-27: Invitations and the bell

An Owner invites a user by the email of an existing account; the invitee accepts or declines from a bell in the app.

**Consequences (testable):**
- Inviting an email that is not a registered account, the Owner's own, an existing Member's, or one with a pending Invitation for that Class gives a field-level error; nothing is created.
- The bell shows the number of pending Invitations and, when opened, each as "{Owner} invited you to {Class} ({N} cards)" with **Accept** and **Decline**. It holds Invitations only. No email is sent.
- Accepting creates the membership and the Member's two Scheduling Records per Card in one transaction; the Class appears in the Member's Classes at once. Declining marks the Invitation declined; the Owner may invite again. An Invitation never expires.
- The Owner's Share modal lists Members (with Remove), pending Invitations (with Cancel) and declined ones (muted, with Invite again).

#### FR-28: Member study

**Consequences (testable):**
- A Shared Class appears in the Member's Classes grid with the label "{Owner}'s" and the Owner's colour; its Folders, Flashcards and Cards are browsable; the card viewer, Learn and Review work exactly as on an owned Class and read and write only the Member's own records.
- No create, edit, move, rename, recolour, share, import or delete control is shown to a Member, and the routes refuse them (FR-5).
- Flashcard counts ("12 new · 3 due") and Stats are per viewer.
- A Member can **Leave** the Class; leaving deletes their membership and their records in it.

#### FR-29: Content changes and membership lifecycle

**Consequences (testable):**
- When the Owner adds a Card by any path, two Scheduling Records are created for **every** Learner of the Class, so the Card appears as new for each Member.
- Editing a Card changes what every Learner sees; no schedule changes.
- Deleting a Card, Flashcard, Folder or Class removes every Learner's records with it; the confirmation names the number of Members ("3 members are studying this") when there are any.
- Removing a Member, or the Member leaving, deletes only that Member's records. Deleting the Owner's account deletes the Class for everyone (FR-21).
- Moving a Flashcard to a Folder in another Class re-creates records for that Class's Learners and drops the ones of Learners who are not in the target Class; the move confirmation says so when it applies.

## 5. Non-Goals (Explicit)

- Quizlet-style Test mode or Match game.
- Public or discoverable sets, sharing links, or collaboration on content: a Member never edits (§4.11; account administration by an admin role is in scope, FR-21). *(Sprint Change 2026-11-17.)*
- Transferring ownership of a Class, nested sharing (a Member inviting others), or sharing a single Folder or Flashcard.
- Email or push notifications; the bell is in-app only and carries Invitations only.
- Shared progress, leaderboards, or seeing another Learner's schedule or grades.
- Native mobile app (responsive web only).
- Audio/pronunciation playback or recording.
- Custom card templates/fields beyond the fixed five (the brief's whole point is *not* requiring template setup).
- A Task that links to a Card, Flashcard, Folder or Class, or an estimate derived from due cards. *(Planner, Sprint Change 2026-11-16.)*
- A Planner quest, penalty, or any Task rule that reads whether a day was "good".
- Automatic rollover of unfinished Tasks, chain-pushing of calendar blocks, or blocking a start because of a conflict — the user moves things.
- Reminders or notifications, time tracking outside a Pomodoro, and sub-tasks. *(Recurring tasks moved into scope by Sprint Change 2026-12-28, FR-22.)*
- Music from YouTube, Spotify, uploads or bundled files; a second catalogue adapter (additive later).
- Manual editing of a Scheduling Record's `interval`/`ease_factor`/`next_review_date`, or a "reset this card's progress" action — v1 scheduling state only changes through FR-8's grading flow.
- A daily new-card cap or settings for it (removed with FR-10; new Cards are introduced only through Learn, FR-17).
- Hierarchy deeper than Class → Folder → Flashcard → Card (see Glossary and FR-5) — no sub-folders, no sub-flashcards, no sub-classes.

## 6. Cross-Cutting NFRs

- **Data durability.** Card, Scheduling Record, and cultivation data must survive normal operation without loss; persistence approach (managed Postgres, backup cadence) is an architecture-phase decision, but "no silent data loss" is a hard requirement here, not optional polish (brief-flagged dealbreaker risk). FR-13 (export) and FR-14 (restore) are the product-level mitigation.
- **Performance (review loop).** Reveal/grade/advance transitions in Review Session must feel instantaneous under rapid repeated input — see FR-9 for the testable interpretation.
- **Performance (general load).** Opening the app and loading the due queue (outside the review loop itself) must feel fast enough not to introduce its own abandonment friction; the architecture phase sets a concrete page-load budget, but this is named here as a requirement distinct from FR-9's sub-100ms in-session standard, not folded into it.
- **Testability.** Domain logic (SM-2 engine) is unit-testable in isolation from API/UI layers; the architecture must support unit, API/integration, and E2E (Playwright) test suites running in CI, per the brief's portfolio goals.
- **Accessibility of input.** Full Unicode/special-character input must work reliably across all Card fields (FR-3) — not just common Latin-1 accented characters.
- **Responsive navigation.** Every destination in the Main nav, including Settings and Log out, is reachable at every viewport width; below 640px a dock replaces the top bar. *(Sprint Change 2026-11-14b.)*
- **Live deployment.** The product ships to a live, publicly accessible deployment (not local-only), per the brief's portfolio success criteria — this is a release requirement for v1, independent of the Phase 2 architecture-documentation/case-study work in §8.2.
- **Timer truth.** The server's session start time is the only clock; a client never reports elapsed time (FR-23). *(Sprint Change 2026-11-16.)*
- **External dependency isolation.** Jamendo (FR-26) is the first outbound call in the product. Its failure degrades music only; no Planner or flashcard feature waits on it. *(Sprint Change 2026-11-16.)*
- **Per-learner isolation.** A Scheduling Record belongs to exactly one user; no route reads or writes another user's record, whatever the Class. *(Sprint Change 2026-11-17.)*

## 7. Aesthetic and Tone

- Calm, distraction-free visual language — a dark app frame with a top bar around a light content panel, pastel tint tiles and pill controls ("Pastel Frame"), light by default with a dark-mode toggle. Not gamified or social. *(Sprint Change 2026-11-14b.)*
- Review Session enforces this most strictly: see FR-11 Focus mode.
- No sound effects, confetti, or gamification flourishes implied by this direction unless explicitly added later. The cultivation progression (FR-12, FR-19) is the one deliberate exception, added by Sprint Change 2026-11-14; it stays visually quiet (text, a thin XP bar, no animation beyond the bar fill, no modals). The one illustration is the realm avatar, a cultivator that changes with the realm. *(Sprint Change 2026-11-14b.)*
- The Planner keeps the same quiet: the timer is a mono figure, the "Done?" prompt is an inline card, and the only sound the product makes is the music the user chose (FR-26). *(Sprint Change 2026-11-16.)*

## 8. MVP Scope

### 8.1 In Scope (Phase 1, ~4–6 weeks per brief)

- Account/session (FR-1, FR-2)
- Card CRUD (FR-3, FR-4)
- Class → Folder → Flashcard organization (FR-5)
- Paste + CSV import as a mode of a Flashcard's "Add cards" (FR-6, FR-7)
- Dual-direction SM-2 engine (FR-8)
- Keyboard-driven review session of learned Cards with focus mode (FR-9, FR-11)
- Flashcard card viewer and Learn session (FR-16, FR-17), with the study-directions setting (FR-18)
- Cultivation progression and Daily Quests (FR-12, FR-19)
- Data export/backup and restore (FR-13, FR-14), admin-only — promoted into Phase 1: data loss is a stated dealbreaker risk for a daily-dependency tool, and export without a restore path isn't actually a backup, so both ship with the MVP rather than waiting for Phase 2 polish.
- Admin role and user management (FR-21) *(Sprint Change 2026-11-14d)*
- Basic progress/stats view (FR-15) — needed so the portfolio success metric SM-4 (retention curve) is observable in the shipped product, not just in raw data.
- Live, publicly accessible deployment (minimal hosting, no architecture docs/case study required at this stage — see §8.2) — required for the brief's portfolio success criteria to be met at all.
- **Phase 1a (Sprint Change 2026-11-17):** Shared Classes (FR-27 … FR-29), built before the Planner.
- **Phase 1b (Sprint Change 2026-11-16):** Planner — tasks and categories (FR-22), Pomodoro (FR-23, FR-24), calendar (FR-25), music (FR-26), after FR-21 and Shared Classes ship.

### 8.2 Out of Scope for MVP

- UI/UX polish pass, full Playwright E2E suite, CI/CD pipeline, architecture documentation, portfolio case study — explicitly Phase 2 per the brief's delivery approach.
- Everything in §5 Non-Goals.

## 9. Success Metrics

**Pre-ship acceptance metrics** (checked before this PRD is considered delivered)
- **SM-1**: New multi-field card captured via paste/import in under 5 seconds, end-to-end (timer defined in FR-6). Validates FR-6, FR-7.
- **SM-3**: Every scenario in the following checklist has a passing, scenario-specific unit test — not a coverage percentage, since "% of edge cases" isn't a tool-measurable figure: (a) interval-reset on Again, (b) EF floor at 1.3 under repeated low grades, (c) EF unchanged on Again, (d) Hard/Good/Easy identical next-interval at equal `repetitions` (per FR-8's worked examples), (e) dual-direction independence, (f) grade-to-quality mapping. Validates FR-8.
- **SM-5**: Product is deployed to a live, publicly accessible URL. Validates the §6 Live Deployment NFR.

**Post-launch longitudinal metrics** (only measurable after weeks/months of real usage — not sign-off gates for this PRD)
- **SM-2**: Reach Trúc Cơ (all of Ngưng Khí, about 34 days of full quests) and then hold 60+ days without a demotion. Validates FR-9, FR-12, FR-15, FR-17, FR-19.
- **SM-4**: Observable, correct SM-2 retention curve — mature cards resurface at mathematically correct intervals, viewable via FR-15. Validates FR-8, FR-15.

**Counter-metrics (do not optimize)**
- **SM-C1**: Grade distribution should not skew toward "Easy"/"Good" as a side effect of quest and penalty pressure — XP kept by dishonest grading defeats the product's purpose. Counterbalances SM-2. Mitigation: no quest or XP rule reads grade values (FR-19). **Acknowledged, unaddressed tension for v1:** no FR introduces a grade-distribution check or similar mitigating mechanism; this is a deliberate choice to ship the core loop first; the information is already visible via FR-15 if the user chooses to look, but nothing surfaces it proactively.
- **SM-C2**: Test coverage percentage alone is not the goal — passing SM-3's checklist, not a coverage-tool percentage, is what counts. Counterbalances SM-3.

## 10. Open Questions

1. Final persistence choice (managed Postgres vs. alternative) and backup cadence — deferred to architecture per the brief.
2. Exact session expiry/lifetime duration (FR-2) — deferred to architecture; no default is fixed in this PRD.
3. General app/due-queue page-load performance budget (§6) — deferred to architecture; distinct from FR-9's in-session transition standard.
4. Live deployment target (§6, SM-5) — hosting platform/provider deferred to architecture; the requirement that it be live and public is fixed, the "where" is not.

## 11. Assumptions Index

None outstanding — all prior `[ASSUMPTION]` tags have been reviewed and confirmed as decisions inline (§4.1 auth scope, §4.2 Unicode-only special-character support, §4.6 sub-100ms transition latency and new-card-only batch cap, §7 dark-mode default with light-mode toggle). This update round (see `.memlog.md`) resolved the adversarial-review and brief-reconciliation findings by confirming: classical (not Anki-style) SM-2 as the binding algorithm (FR-8), restore-from-backup as Phase 1 scope (FR-14), ≥1-graded-card as the streak-completion bar (FR-12), and reinstatement of live deployment (§6, SM-5) and a progress/stats view (FR-15) per the brief's portfolio criteria.
