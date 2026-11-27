# Dinacharya

> *Dinacharya* (दिनचर्या) is the Sanskrit word for "daily routine". This is a local-first, offline-capable Android/iOS app for managing tasks, habits and your whole day. It is a real mobile app, installed as an APK, not a web app.

**Owner:** Siddhant Jain
**Platform:** Android first (APK), iOS-compatible codebase
**Backend:** None at first. Optional later (see Section 12).

---

## 1. Vision and principles

1. **Mobile-native.** Installed APK, home-screen widgets, local notifications, biometrics, haptics.
2. **Offline-first / local-first.** All data lives in SQLite on the phone. The app never needs the internet.
3. **Fast capture.** Adding a task should take under 3 seconds (quick-add, natural language, voice, share sheet).
4. **Everyday reliability.** Reminders must fire on time, recurring tasks must never be lost.
5. **Your data is yours.** Full JSON/CSV export and backup/restore.
6. **Backend later, not now.** The data layer is designed so a sync backend can be added without a rewrite.

---

## 2. Tech stack (chosen)

| Layer | Choice | Why |
|---|---|---|
| Framework | **React Native + Expo (SDK latest) + TypeScript** | One codebase, fast iteration, EAS builds APKs |
| Navigation | **Expo Router** | File-based routing, deep links |
| Styling | **NativeWind (Tailwind for RN)** | Fast, consistent theming, dark mode |
| State | **Zustand** | Tiny, simple, no boilerplate |
| Database | **expo-sqlite + Drizzle ORM** | Offline, relational, typed, migrations |
| Notifications | **expo-notifications** | Local scheduled reminders, actions (snooze/done) |
| Recurrence | **rrule** (RFC 5545) | Industry-standard recurring rules |
| Date/time | **date-fns** (+ **chrono-node** for natural language) | Small, tree-shakeable |
| Gestures/animation | **react-native-reanimated + gesture-handler** | Smooth 60fps UI |
| Lists/drag | **react-native-draggable-flatlist** | Reorder tasks |
| Forms/validation | **react-hook-form + zod** | Typed validation |
| Secure storage | **expo-secure-store** | Settings, optional API keys |
| Build | **EAS Build** (APK) | Cloud builds, no Android Studio needed for release |
| CI/VCS | **GitHub + GitHub Actions** | Lint, test, build, release APK |
| Testing | **Jest + React Native Testing Library**, **Maestro** (E2E) | Unit + flow tests |

> Rule: always install Expo-compatible versions with `npx expo install <pkg>` so versions match the SDK.

> Important: features needing native code (widgets, geofencing, share intent, speech recognition) do **not** work in Expo Go. Use a **development build** (`expo-dev-client`) from Phase 1 onward so nothing needs to be re-architected later.

---

## 3. Architecture

```
UI (screens, components)
   ↓ hooks
Stores (Zustand)  ← UI state, filters, settings
   ↓
Repositories (TaskRepo, HabitRepo, ProjectRepo...)  ← only layer that touches the DB
   ↓
Drizzle ORM → expo-sqlite (local DB)
   ↓
Services: NotificationService, RecurrenceService, BackupService, ParserService
```

**Key rules**
- UI never calls the DB directly; it goes through repositories.
- Every table has `id` (UUID), `createdAt`, `updatedAt`, `deletedAt` (soft delete) and `syncState`. This costs nothing now and makes sync possible later.
- Services are plain TypeScript modules, so they are unit-testable without React.

### Folder structure

```
dinacharya/
├─ app/                      # Expo Router screens
│  ├─ (tabs)/
│  │  ├─ today.tsx
│  │  ├─ upcoming.tsx
│  │  ├─ calendar.tsx
│  │  ├─ habits.tsx
│  │  └─ more.tsx
│  ├─ task/[id].tsx          # task detail/edit
│  ├─ project/[id].tsx
│  ├─ focus.tsx              # pomodoro
│  ├─ stats.tsx
│  └─ settings/
├─ src/
│  ├─ db/                    # schema.ts, migrations, client.ts
│  ├─ repositories/
│  ├─ services/              # notifications, recurrence, parser, backup, focus
│  ├─ stores/
│  ├─ components/
│  ├─ hooks/
│  ├─ theme/
│  └─ utils/
├─ assets/
├─ .github/workflows/        # ci.yml, release.yml
├─ eas.json
├─ app.json
└─ DINACHARYA_PROJECT_PLAN.md
```

---

## 4. Data model (SQLite)

```ts
tasks:        id, title, notes, projectId, dueAt, hasTime, priority (0-3),
              status (todo|done), completedAt, isPinned, parentId (subtask),
              sortOrder, repeatRule (RRULE string), repeatEndAt,
              reminderOffsetMin, locationId, createdAt, updatedAt, deletedAt, syncState
projects:     id, name, color, icon, sortOrder, isArchived, ...
tags:         id, name, color
task_tags:    taskId, tagId
checklist_items: id, taskId, text, isDone, sortOrder
reminders:    id, taskId, triggerAt, notificationId, type (time|location)
habits:       id, name, color, frequency (RRULE), targetPerPeriod, createdAt, ...
habit_logs:   id, habitId, date (YYYY-MM-DD), count
attachments:  id, taskId, type (image|file|audio), localUri, name, size
locations:    id, name, lat, lng, radiusM
focus_sessions: id, taskId, startedAt, endedAt, plannedMin, type (focus|break)
settings:     key, value
```

**Soft delete + Trash:** deleting sets `deletedAt`; Trash screen restores or purges after 30 days.

---

## 5. Feature specification and how each is built

Legend: **Phase** = when it ships (see Section 6).

### 5.1 Core

#### F1. Create, edit, delete, complete tasks (Phase 1)
- **What:** Title, notes, due date/time, priority; complete with a checkbox; swipe actions.
- **How:** `TaskRepo` with `create/update/softDelete/toggleDone`. Task form built with react-hook-form + zod (title required, max length). Swipe actions via `react-native-gesture-handler` `Swipeable`: swipe right = complete, swipe left = delete with undo snackbar. Completion animates via Reanimated (strike-through + fade).
- **Edge cases:** completing a recurring task creates the next occurrence (see F10).

#### F2. Due date, time and priority (Phase 1)
- **How:** `@react-native-community/datetimepicker` for date/time. `hasTime` flag distinguishes "all-day" from timed tasks. Priority stored as integer 0-3 and shown as colored flags. Sorting: overdue → priority → due time → manual order.

#### F3. Today / Upcoming / Overdue / Completed views (Phase 1-2)
- **How:** Each view is a SQL query in `TaskRepo` (indexed on `dueAt`, `status`, `deletedAt`).
  - Today: `dueAt` within local day or overdue and not done
  - Upcoming: next 7/30 days grouped by day using `SectionList`
  - Overdue: `dueAt < now AND status = todo`
  - Completed: grouped by completion date
- Use a `useLiveQuery`-style hook (Drizzle's live queries for expo-sqlite) so lists update automatically.

#### F4. Search and filters (Phase 2)
- **How:** SQLite **FTS5** virtual table over title + notes for instant search. Filter chips for project, tag, priority, date range, has-reminder. Filters live in a Zustand store and compile into a query builder. Save frequent filters as "Smart Lists".

#### F5. Local reminders (Phase 3)
- **How:** `NotificationService.schedule(task)` computes trigger time (`dueAt - reminderOffsetMin`) and calls `Notifications.scheduleNotificationAsync`; store returned `notificationId` in `reminders` so it can be cancelled or rescheduled on edit/complete/delete.
- Android: create notification channels (`reminders`, `daily-summary`, `focus`); request `POST_NOTIFICATIONS` and exact-alarm permission; guide the user to disable battery optimization for the app (Settings screen with a how-to).
- **Reschedule safety net:** on every app launch, run `reconcileNotifications()` which compares the DB with scheduled notifications and fixes any mismatch.

---

### 5.2 Organization

#### F6. Projects/lists, categories and tags (Phase 2)
- **How:** `projects` table (color + icon) and many-to-many `task_tags`. Project screen = filtered task list. Color picker and icon picker components. Inbox is a default project that cannot be deleted.

#### F7. Subtasks and checklists (Phase 2)
- **How:** Two levels only, to keep it usable. Subtasks are real tasks with `parentId`. Lightweight checklist items live in `checklist_items`. Parent shows progress ("3/5") computed by query. Completing all subtasks prompts to complete the parent.

#### F8. Drag-and-drop reorder (Phase 2)
- **How:** `react-native-draggable-flatlist`. Store `sortOrder` as fractional index (e.g. midpoint between neighbors) so a reorder updates one row, not the whole list. Rebalance occasionally.

#### F9. Pinned/starred tasks (Phase 2)
- **How:** `isPinned` boolean; pinned section at the top of Today and Project views. Long-press menu action.

#### F9b. Archive and Trash (Phase 2-3)
- **How:** Projects get `isArchived`; tasks use `deletedAt`. A Trash screen lists soft-deleted items with Restore/Delete forever. A background cleanup runs on app start to purge items older than 30 days.

#### F9c. Bulk actions (Phase 3)
- **How:** Long-press enters multi-select mode (selection set in Zustand). Bottom action bar: complete, move to project, set priority, add tag, delete. Executed in a single DB transaction.

---

### 5.3 Everyday productivity

#### F10. Recurring tasks (Phase 3), the most important feature
- **How:** Store an RFC 5545 string (e.g. `FREQ=WEEKLY;BYDAY=MO,WE;INTERVAL=1`) in `repeatRule`. The `rrule` library computes the next occurrence. UI: presets (daily, weekdays, weekly, monthly, yearly) plus a custom builder ("every 2nd Tuesday", "last day of month").
- **Strategy: "complete → spawn next".** When a recurring task is completed, mark it done and insert the next occurrence as a new row (keeps history and stats). Option per task: repeat from **due date** (fixed schedule) or from **completion date** (flexible, e.g. "water plants 3 days after last time").
- **Notifications:** schedule only the next 14 days of occurrences (iOS caps pending notifications at 64) and top up on app open and via a background task.
- **Tests:** heavy unit tests for month-end, DST changes, leap years, timezone changes.

#### F11. Habit tracking with streaks (Phase 4)
- **How:** Separate `habits` and `habit_logs` tables (a habit is not a task). Frequency via RRULE (daily, 3x/week...). Streak calculation: walk back from today through scheduled days; a streak breaks when a scheduled day has no log. Store nothing derived; compute on read (fast enough for personal data). UI: heatmap (GitHub-style) built with `react-native-svg`, current/best streak, check-in with haptic feedback. Optional "freeze day" so one miss does not reset a streak.

#### F12. Daily planner and calendar view (Phase 4)
- **How:** `react-native-calendars` for month view with dot markers per day (computed from a grouped query). Day view = timeline of timed tasks (custom component with time slots). Tap a day to see tasks; drag a task onto a day to reschedule. Optional device calendar read-only overlay using `expo-calendar`.

#### F13. Quick-add with natural language (Phase 3)
- **How:** `ParserService.parse("Pay rent tomorrow 6pm !high #bills @home")` using **chrono-node** for dates/times, plus a small tokenizer for `!priority`, `#project`, `@tag`, and `every ...` for recurrence ("every weekday" → RRULE). The input shows live parsed chips under the text field so the user sees what will be created. Fully offline, no AI required. Unit-test with 100+ phrases.

#### F14. Pomodoro / focus timer (Phase 4)
- **How:** Timer based on stored **timestamps** (`startedAt`, `plannedMin`), not a ticking counter, so it survives app backgrounding. Schedule a notification for the end of the session. Persist sessions in `focus_sessions` and link to a task. Settings: focus length, short/long break, auto-start next. Use `expo-keep-awake` while the timer screen is open. An ongoing notification shows remaining time on Android.

#### F15. Daily summary notification (Phase 3)
- **How:** A repeating daily notification at a user-chosen time (e.g. 8:00). Because the content (task count) changes, schedule it as a rolling set of the next 7 days and rewrite the body text each time the app opens or tasks change. Add an evening "review/plan tomorrow" option.

#### F16. Snooze and notification actions (Phase 3)
- **How:** `Notifications.setNotificationCategoryAsync` with actions: **Done**, **Snooze 10m / 1h / Tomorrow**. A response listener (works when app is in background via a background notification task) updates the DB and reschedules.

---

### 5.4 Smart extras

#### F17. Location-based reminders (Phase 5)
- **How:** `expo-location` geofencing + `expo-task-manager`. Save places (Home, Office, Gym) in `locations`; task links to a place with enter/exit trigger. Needs background location permission with a clear explanation screen. Note: geofencing needs a dev/production build, not Expo Go. Limit active geofences (Android ~100).

#### F18. Voice input (Phase 5)
- **How:** `expo-speech-recognition` (on-device where available). Press mic → transcript → passed through `ParserService` (F13) → preview chips → save. Works offline on supported Android devices.

#### F19. Attachments and photos (Phase 5)
- **How:** `expo-image-picker`, `expo-document-picker`, camera. Copy files into the app's `documentDirectory/attachments/<taskId>/` (do not rely on temp URIs). Store metadata in `attachments`. Thumbnails for images; open files with `expo-sharing`/intent. Include attachments in backups (zip).

#### F20. Share extension: "add to todo" from any app (Phase 5)
- **How:** `expo-share-intent` (Android share target for text, links, images). Shared text opens quick-add pre-filled; shared URL becomes a task with the link in notes; shared image becomes an attachment.

#### F21. AI task breakdown / auto-prioritization (Phase 6, optional)
- **How:** Two safe options:
  1. **Bring-your-own-key:** the user pastes their own Claude API key into Settings (stored in `expo-secure-store`); the app calls the API directly. Fine for a personal app.
  2. **Via backend proxy** (once a backend exists): the key stays on the server.
- Never hard-code an API key in the app bundle; an APK can be decompiled. Features: "Break this task into subtasks", "Suggest priorities for today", "Plan my day". The AI returns JSON that is validated with zod before it touches the DB.

#### F22. Weekly review and productivity stats (Phase 6)
- **How:** SQL aggregates (tasks completed per day/week, on-time rate, busiest projects, focus minutes, habit consistency). Charts via `react-native-gifted-charts` or `victory-native`. A Sunday "weekly review" screen: what you completed, what slipped, and a prompt to plan next week.

---

### 5.5 App-level quality

#### F23. Dark mode and theming (Phase 2)
- **How:** NativeWind `dark:` variants + a theme context following system setting with a manual override (System/Light/Dark). Accent color picker. Optional AMOLED black theme.

#### F24. Home-screen widgets (Phase 5)
- **How:** `react-native-android-widget`: Today list widget, quick-add widget, habit streak widget. Widgets render from a snapshot of data written by the app (via the headless task) whenever tasks change. Requires a development/production build.

#### F25. Biometric lock (Phase 5)
- **How:** `expo-local-authentication` on app open/resume (configurable grace period: immediately / 1 min / 5 min). Falls back to device PIN. Hide content in the app switcher with a privacy screen.

#### F26. Data export/import and backup (Phase 4)
- **How:** `BackupService.export()` dumps all tables to a versioned JSON (`{ schemaVersion, exportedAt, tables }`) and optionally a zip with attachments; share via `expo-sharing` to Drive/WhatsApp/etc. `import()` validates with zod, offers Merge or Replace, runs in one transaction. CSV export of tasks for spreadsheets. Optional automatic weekly backup to a user-chosen folder with `expo-file-system` Storage Access Framework.

#### F27. Cloud sync with login (Phase 7, optional, after everything else)
- See Section 12.

#### F28. Haptics, animations, accessibility (continuous)
- **How:** `expo-haptics` on complete/streak/drag. Reanimated layout animations for list changes. Accessibility labels on every control, 48dp touch targets, support for font scaling, sufficient color contrast, TalkBack testing before each release.

#### F29. Onboarding and settings (Phase 2)
- **How:** 3-screen onboarding that requests notification permission in context (not on first launch blindly). Settings: theme, default reminder offset, week start day, daily summary time, notification help (battery optimization guide), backup, biometric lock, about/version.

---

## 6. Roadmap

| Phase | Goal | Contents | Exit check |
|---|---|---|---|
| **0. Setup** | Foundation | Expo + TS project, dev build, NativeWind, Expo Router, ESLint/Prettier, Husky, GitHub repo, CI, EAS config | `eas build` APK installs on your phone |
| **1. Core CRUD** | Usable todo | SQLite + Drizzle + migrations, F1, F2, F3 (Today/All) | You can add/complete/delete tasks and data persists |
| **2. Organization** | Structure | F4, F6, F7, F8, F9, F23, F29 | Projects, tags, subtasks, search, dark mode working |
| **3. Time-aware** | Reliable reminders | F5, F10, F13, F15, F16, F9b, F9c | Reminders fire with app killed; recurring tasks correct for 30 days |
| **4. Productivity** | Daily-driver | F11, F12, F14, F26 | Habits, calendar, focus timer, backup/restore |
| **5. Native power** | Phone-native | F17, F18, F19, F20, F24, F25 | Widgets, share-to-app, voice, geofence, lock |
| **6. Insight & AI** | Smart | F21, F22 | Stats, weekly review, AI helpers |
| **7. Backend (optional)** | Accounts and sync | F27 | Two devices stay in sync |

**Rule:** use the app yourself from the end of Phase 1 (dogfooding). Real daily use reveals more than any plan.

---

## 7. Build and APK distribution

### 7.1 `eas.json`

```json
{
  "cli": { "version": ">= 12.0.0" },
  "build": {
    "development": {
      "developmentClient": true,
      "distribution": "internal",
      "android": { "buildType": "apk" }
    },
    "preview": {
      "distribution": "internal",
      "android": { "buildType": "apk" }
    },
    "production": {
      "android": { "buildType": "apk" }
    }
  }
}
```

### 7.2 Commands

```bash
npm i -g eas-cli
eas login
eas build:configure
eas build -p android --profile development   # dev client APK (for daily development)
eas build -p android --profile preview       # installable APK for daily use
```

Download the APK link from the EAS dashboard, open it on your phone, and allow "install from unknown sources" once.

### 7.3 Versioning
- Semantic versions (`0.1.0` → `1.0.0`). Bump `version` in `app.json`; set `android.versionCode` to auto-increment (`"appVersionSource": "remote"` + `"autoIncrement": true`).
- **Signing:** let EAS manage the keystore, and **back up the keystore credentials** (`eas credentials`). Losing it means future APKs cannot update the installed app.

### 7.4 Updating the app on your phone
- Install the new APK over the old one (same signing key keeps all data).
- Optional: **EAS Update** (OTA) for JS-only changes without rebuilding the APK.

---

## 8. GitHub workflow

- **Repo:** `dinacharya` (private while developing; public when you want it as a portfolio piece).
- **Branches:** `main` (always working) ← `feature/<name>` via pull requests, even when working solo, to keep history clean.
- **Commits:** Conventional Commits (`feat: add recurring task builder`, `fix: month-end recurrence`).
- **Issues/Projects:** one GitHub issue per feature (F1…F29) using this document as the backlog; a Kanban board per phase.
- **GitHub Actions**
  - `ci.yml` on every PR: install → `tsc --noEmit` → ESLint → Jest.
  - `release.yml` on tag `v*`: run `eas build --non-interactive -p android --profile preview` and attach the APK to a **GitHub Release**.
- **Secrets:** `EXPO_TOKEN` in GitHub repository secrets. Never commit keystores, `.env`, or API keys.
- **`.gitignore`:** `node_modules`, `.expo`, `android/` and `ios/` (if using prebuild), `*.keystore`, `.env*`.
- **Docs:** keep `README.md` (screenshots, setup, how to install the APK) and this plan in the repo; add a `CHANGELOG.md`.

---

## 9. Testing strategy

- **Unit (Jest):** recurrence logic, natural-language parser, streak calculation, sort-order math, backup import/export validation. These are the bug-prone parts; target high coverage here.
- **Component (RNTL):** task form, task item, filters.
- **E2E (Maestro):** create task → set reminder → complete; recurring flow; backup/restore.
- **Manual device checklist before each release:** reminders with app killed, after reboot, with battery saver on, after timezone change, TalkBack, dark mode, small screen, large font.
- **DB migrations:** test upgrading from every previous schema version with sample data.

---

## 10. Performance, security, privacy

- Index `tasks(dueAt, status, deletedAt)`, `tasks(projectId)`, FTS5 for search. Use `FlashList` for long lists.
- Wrap multi-row writes in transactions.
- No analytics or tracking by default; all data stays on the device.
- Optional app lock (F25); attachments stored in app-private storage.
- Disable Android auto-backup of sensitive data or document it (`android:allowBackup`) based on your preference.
- Handle permission denial gracefully everywhere (notifications, location, mic, camera).

---

## 11. Known gotchas (read before building)

1. **Expo Go is not enough.** Widgets, geofencing, share intent and speech need a development build. Start with `expo-dev-client` on day one.
2. **Notification reliability on Android** varies by manufacturer (battery optimization kills background work). Add a guided setup screen and use the reconcile-on-launch safety net.
3. **Recurring tasks are the hardest part.** Build the RRULE service in isolation with tests before wiring it to UI.
4. **Time zones/DST.** Store due dates as UTC timestamps plus a `hasTime` flag; compute "today" using the device's local zone at read time.
5. **Do not store derived data** (streaks, counts) unless you measure a performance problem.
6. **Keystore loss = cannot update the installed app.** Back it up.
7. **Never embed API keys** in the APK.

---

## 12. Optional later: backend and authentication

Only after the full app is complete and you decide you want it.

**Why the design is ready:** every row already has UUID ids, `updatedAt`, `deletedAt`, `syncState`.

**Option A: Supabase (recommended):** Auth (email/Google), Postgres, Row Level Security so users only see their rows.
**Option B: Own backend:** FastAPI + PostgreSQL (fits your existing skills), JWT auth.

**Sync approach (simple and robust):**
1. Client keeps writing to local SQLite first (UI unchanged).
2. A `SyncService` pushes rows where `syncState = 'dirty'` and pulls rows changed since `lastSyncAt`.
3. Conflict rule: **last-write-wins by `updatedAt`** per row (good enough for a personal app); soft deletes sync as tombstones.
4. Trigger sync on app open, on connectivity regained, and periodically in a background task.
5. Attachments sync to object storage (Supabase Storage / S3) by reference.
6. AI features (F21) move to a server-side proxy so no key ships in the app.
7. Add login screen, account deletion, and "export all my data".

---

## 13. Definition of done (per feature)

- [ ] Works offline on a real device (not only an emulator)
- [ ] Handles empty, loading and error states
- [ ] Dark mode and large-font checked
- [ ] Accessibility labels added
- [ ] Unit tests for logic-heavy parts
- [ ] DB migration included (if schema changed)
- [ ] Merged via PR with CI green
- [ ] Added to CHANGELOG

---

## 14. Immediate next steps

1. Create the GitHub repo `dinacharya` and add this file.
2. `npx create-expo-app@latest dinacharya -t` (TypeScript + Expo Router template).
3. Install NativeWind, Drizzle, expo-sqlite, Zustand, expo-dev-client.
4. Build and install the first **development APK** on your phone.
5. Start Phase 1: schema → `TaskRepo` → Today screen → task form.
