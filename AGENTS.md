# Dinacharya — Agent Operating Rules

Read `DINACHARYA_PROJECT_PLAN.md` and `DESIGN_SYSTEM.md` in the repository root before making any changes.

## Hard Architectural Rules

1. **Expo Router root is `src/app/` — NEVER create a root `app/` directory.**
   All routes live under `src/app/` (e.g., `src/app/_layout.tsx`, `src/app/(tabs)/today.tsx`, `src/app/task/[id].tsx`).
2. **Offline-first / local-first SQLite architecture:**
   UI screens and components NEVER query SQLite directly. Data flows strictly:
   `UI -> Hooks / Zustand Stores -> Repositories (src/repositories/) -> Drizzle ORM -> expo-sqlite`.
3. **Sync-ready tables:**
   Every persisted entity table includes `id` (UUID), `createdAt`, `updatedAt`, `deletedAt` (soft delete), and `syncState`.
4. **Package installs:**
   Always install Expo-compatible packages with `npx expo install <pkg>` so versions match Expo SDK 58.
   Never install web-only DOM libraries such as `lenis`.
5. **Visual consistency:**
   Follow `DESIGN_SYSTEM.md` (Botanical Olive & Warm Cream palette, opaque earthy cards, pebble-sand pills, tangerine `#FF5D22` accents, `#3E4539` floating dock, 48dp touch targets, multi-screen separation). Never use callback-form `style={({ pressed }) => ...}` props on `Pressable`, and never cram unrelated modules onto one screen.
6. **Scope discipline:**
   Execute only the active sub-phase prompt. Do not modify files outside the prompt's explicit file list, and never report completion while any verification check or test fails.
7. **Secrets & signing hygiene:**
   Never commit `.env*`, `*.keystore`, `*.jks`, or hardcoded API keys.
8. **Expo Router SDK 58 navigation boundary:**
   Use `expo-router` and `expo-router/ui` (`Tabs`, `TabSlot`, `TabList`, `TabTrigger`) exclusively for routing, focus hooks (`useFocusEffect`), and custom tab bars. NEVER install or import `@react-navigation/*` packages directly.
