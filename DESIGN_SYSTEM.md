# Dinacharya Design System

Visual identity and UI engineering contract for **Dinacharya** (Android-first React Native + Expo Router app).
Every UI screen and component from Phase 1a onward must follow these tokens and layout rules.

---

## 1. Visual Direction: Misty Sage Glass

Calm, airy, high-craft daily routine aesthetic inspired by soft botanical slate-teal gradients, frosted alabaster cards, crisp dark pine-teal active controls, and warm coral/amber energy accents.

### Color Palette — Light Theme (Default Signature)

| Token | Value | Usage |
|---|---|---|
| `bgGradientTop` | `#8FA8A3` | Screen canvas top (misty sage) |
| `bgGradientMid` | `#6B8783` | Screen canvas mid (eucalyptus slate) |
| `bgGradientBottom` | `#4A6562` | Screen canvas bottom (deep sage slate) |
| `surfaceGlass` | `rgba(240, 245, 244, 0.78)` | Primary frosted cards |
| `surfaceGlassSubtle` | `rgba(255, 255, 255, 0.42)` | Nested pills, filter chips, inactive toggles |
| `surfaceSolidFallback` | `#DCE5E3` | Low-overhead Android card fallback |
| `surfacePure` | `#FFFFFF` | Active tab capsule, search bar pill, inactive dock buttons |
| `glassBorder` | `rgba(255, 255, 255, 0.55)` | 1px card & pill rim highlight |
| `accentPrimary` | `#0D3B37` | Floating bottom dock, primary CTA, active chart bar, toggle ON |
| `accentSecondary` | `#264B47` | Dark status pills ("Good", "Active", priority chips) |
| `accentSoftMint` | `#498A82` | Progress curves, habit heatmap mid-fill |
| `accentCoral` | `#EA6A3B` | High priority (P3), streak flame, overdue alert badge |
| `accentAmber` | `#F09A3E` | Medium priority (P2), focus timer glow, reminder badge |
| `textPrimary` | `#112422` | Primary copy on light glass cards (WCAG AAA contrast) |
| `textSecondary` | `#4F6663` | Subtitles, metadata, timestamps on light glass cards |
| `textOnDark` | `#FFFFFF` | Screen headers on sage canvas & labels on `#0D3B37` pills |
| `textOnDarkMuted` | `rgba(255, 255, 255, 0.78)` | Date subheaders & helper copy on sage canvas |
| `danger` | `#D64545` | Destructive swipe delete & irreversible actions |

### Color Palette — Dark & AMOLED Themes (Wired in Phase 2b)

| Token | Dark Value | AMOLED Value | Usage |
|---|---|---|---|
| `bgCanvas` | `#0B1514` | `#000000` | Dark screen background |
| `surfaceGlass` | `rgba(24, 44, 42, 0.88)` | `#101918` | Card container |
| `glassBorder` | `rgba(143, 168, 163, 0.18)` | `rgba(143, 168, 163, 0.16)` | 1px card border |
| `accentPrimary` | `#5EC2B7` | `#5EC2B7` | Active controls & primary highlights |
| `textPrimary` | `#F2F7F6` | `#FFFFFF` | Primary text |
| `textSecondary` | `#9AB2AE` | `#9AB2AE` | Secondary metadata |

---

## 2. Surfaces, Shape & Spacing

- **Spacing grid:** Strict 4pt/8pt rhythm (`4, 8, 12, 16, 20, 24, 32`).
- **Screen horizontal padding:** `20px`.
- **Card radius:** `24px` (`rounded-3xl`) for primary cards; `16px` (`rounded-2xl`) for nested tiles; `9999px` (`rounded-full`) for pills, search input, circular icon buttons, and the floating bottom dock.
- **Card internal padding:** `16px`–`20px` with `12px`–`16px` vertical gap between stacked cards.
- **Floating Bottom Navigation Dock:**
  - Deep pine-teal pill (`#0D3B37`, `rounded-full`, `height: 64px`, `padding: 6px`) floating `16px` above the bottom safe-area inset.
  - Active tab renders as an expanded crisp white capsule (`#FFFFFF`) containing both icon and label in `#0D3B37`.
  - Inactive tabs render as `48x48` crisp white circular icon buttons (`#FFFFFF`) with `#0D3B37` stroke icons.
- **Scroll clearance:** Every scrollable screen adds at least `112px` bottom content padding so the last item never hides behind the floating dock.

---

## 3. Multi-Screen Information Architecture

Never cram tasks, habits, calendar, stats, and settings onto a single screen. Each tab owns one clear job:

1. **Today (`src/app/(tabs)/today.tsx`):** Greeting + local date header, search/quick-add trigger pill, compact horizontal summary strip (Today count, Overdue, Streak), pinned tasks, and today's task list.
2. **Upcoming (`src/app/(tabs)/upcoming.tsx`):** Grouped chronological feed (`SectionList` / `FlashList`) for the next 7–30 days + Overdue & Completed toggles.
3. **Calendar (`src/app/(tabs)/calendar.tsx`):** Month dot-marker calendar + dedicated day timeline view.
4. **Habits (`src/app/(tabs)/habits.tsx`):** Habit check-in cards with haptic toggles, streak counters, and GitHub-style SVG heatmaps.
5. **More / Profile (`src/app/(tabs)/more.tsx`):** Clean grouped settings rows (matching the glass card list style) leading to Projects, Focus Timer, Stats, Trash, Backup/Restore, and Settings.

Detail/edit flows (`src/app/task/[id].tsx`, `src/app/project/[id].tsx`, `src/app/focus.tsx`, `src/app/stats.tsx`) push onto the root stack cleanly with a circular frosted back button in the top-left header.

---

## 4. Typography & UI/UX Pro Max Quality Standards

- **Font hierarchy:** Geometric sans (`Plus Jakarta Sans` once bundled in Phase 1a; clean system sans fallback) + monospace (`JetBrains Mono`) for numeric stats, timers, and streak counts.
  - Greeting / Screen Title: `26px` SemiBold, tight tracking (`-0.4`)
  - Section Header: `16px` SemiBold
  - Card Metric / Primary Task Title: `16px`–`18px` Medium/SemiBold
  - Body / Notes: `14px` Regular, `lineHeight: 20`
  - Caption / Badges / Timestamps: `12px` Medium
- **Touch targets:** Every interactive control (checkboxes, header icon buttons, dock icons, swipe triggers) must be at least **`48dp x 48dp`** (use `hitSlop` when the visual icon is smaller).
- **Accessibility:** WCAG AA contrast (`>= 4.5:1` for body text, `>= 3:1` for large text/icons), explicit `accessibilityLabel` and `accessibilityRole` on every control, and resilient layouts under Android font scaling.
- **Empty, loading & error states:** Every list screen must render an intentional frosted empty-state card with a clear primary action — never a blank screen.
- **Icons:** Clean outline/duotone icon set (`lucide-react-native`), consistent `1.75px` stroke width, zero raw emojis as primary UI chrome.

---

## 5. Native Smooth Scrolling & Motion Rules

- **No web-only scroll libraries:** Do NOT install or use `lenis` (it targets browser DOM scroll containers and does not work on native React Native Android views).
- **Native 60/120fps scrolling stack:**
  - Use **`@shopify/flash-list`** for long task/history lists and standard native `ScrollView` / `SectionList` with `overScrollMode="never"` or subtle bounce where appropriate.
  - Use **`react-native-reanimated`** (`useAnimatedScrollHandler`, spring physics `damping: 18, stiffness: 180`, and `LinearTransition.springify()`) for header parallax, floating-dock transitions, checkbox strike-throughs, and list reordering.
  - Use **`react-native-gesture-handler`** for 60fps swipe-to-complete / swipe-to-delete and drag-and-drop.
  - Pair meaningful interactions (complete task, check in habit, reorder snap) with subtle **`expo-haptics`** feedback.
