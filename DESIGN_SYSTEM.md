# Dinacharya Design System

Visual identity and UI engineering contract for **Dinacharya** (Android-first React Native + Expo Router app).
Every UI screen and component must follow these tokens and layout rules.

---

## 1. Visual Direction: Botanical Olive & Warm Cream (Tactile Editorial)

Warm, grounded daily routine aesthetic built around parchment-cream canvases, muted botanical dark-olive workspace screens, opaque earthy stacked cards, pebble-sand metadata pills, bold editorial serif titles, and high-energy tangerine action accents.

### Color Palette — Signature Theme

| Token | Value | Usage |
|---|---|---|
| `canvasCream` | `#ECE9DD` | Primary light canvas (Today, Upcoming, New/Edit Task) |
| `canvasOliveDark` | `#596152` | Dark botanical canvas (Workspace/More, Calendar, Habits) |
| `canvasDeep` | `#3E4539` | Floating bottom navigation dock & deep accents |
| `cardCream` | `#F4F2E8` | Bright warm cream card (Pinned / High priority / light tiles) |
| `cardMint` | `#74B49B` | Botanical eucalyptus-mint card (Medium / Timed tasks & Today stat tile) |
| `cardOlive` | `#7D8871` | Sage-olive card (Standard / Completed tasks & Projects tile) |
| `cardTaupe` | `#62685B` | Charcoal-taupe card (Overdue tasks & Overdue stat tile) |
| `cardDeep` | `#484F42` | Deep olive tile & dark secondary surface |
| `sandPill` | `#D4D0C2` | Unselected filter pills, schedule/priority chips on cream canvas |
| `olivePillDark` | `#525A4B` | Time badge on olive cards, secondary dark CTA button |
| `accentOrange` | `#FF5D22` | Vibrant tangerine CTA, active bottom-dock pill, overdue/urgent badge |
| `inkPrimary` | `#1A1E17` | High-contrast primary ink on cream, mint, sand, and tangerine |
| `inkSecondary` | `#4F5648` | Secondary labels & subtitles on cream canvas |
| `inkOnDark` | `#F4F2E8` | Primary cream text on olive, taupe, and dark canvas |
| `inkOnDarkMuted` | `#D2D6C8` | Secondary metadata on dark surfaces |
| `borderWarm` | `#D6D2C2` | 1px subtle rim on cream canvas (circular back buttons, inputs) |
| `borderOnDark` | `rgba(244, 242, 232, 0.28)` | 1px subtle rim on dark olive canvas |
| `danger` | `#C94A38` | Destructive swipe-delete & irreversible actions |
| `success` | `#4E8E74` | Swipe-complete action & confirmation states |

### Color Palette — Dark & AMOLED Overrides (Wired in Phase 2b)

| Token | Dark Value | AMOLED Value | Usage |
|---|---|---|---|
| `canvasDark` | `#1C2019` | `#000000` | Dark screen background |
| `surfaceDark` | `#282E24` | `#121510` | Primary dark card |
| `accentOrange` | `#FF6E38` | `#FF6E38` | Active controls & urgent highlights |
| `textPrimary` | `#F4F2E8` | `#FFFFFF` | Primary text |
| `textSecondary` | `#B2B8A9` | `#B2B8A9` | Secondary metadata |

---

## 2. Surfaces, Shape & Spacing

- **Spacing grid:** Strict 4pt/8pt rhythm (`4, 8, 12, 16, 20, 24, 32`).
- **Screen horizontal padding:** `20px`.
- **Card radius:** `26px` for stacked task cards and 2×2 workspace tiles; `18px` for inputs and nested blocks; `9999px` (`pill`) for metadata badges, schedule/priority selectors, CTA buttons, and the floating bottom dock.
- **100% Opaque Task Cards:** Task cards never use translucent backgrounds so swipe actions never bleed through on Android.
- **Floating Bottom Navigation Dock:**
  - Deep charcoal-olive pill (`#3E4539`, `height: 64px`, `borderRadius: 9999`) floating above the bottom safe-area inset.
  - Active tab renders as an expanded vibrant tangerine capsule (`#FF5D22`) with `#1A1E17` icon and bold label.
  - Inactive tabs render as `48x48` warm cream circles (`#F4F2E8`) with `#1A1E17` stroke icons.
- **Scroll clearance:** Every scrollable tab screen adds at least `176px` bottom content padding so no card hides behind the floating dock or FAB.

---

## 3. Multi-Screen Information Architecture

Never cram tasks, habits, calendar, stats, and settings onto a single screen:

1. **Today (`src/app/(tabs)/today.tsx`):** Warm cream canvas, editorial serif greeting + date, 2-column Mint/Taupe live summary tiles, sand/tangerine scope pills (`Today`, `Overdue`, `Completed`), opaque stacked task cards, and tangerine `+` FAB.
2. **Upcoming (`src/app/(tabs)/upcoming.tsx`):** Warm cream canvas, 7-day / 30-day pill switcher, chronological day sections, and opaque stacked task cards.
3. **Calendar (`src/app/(tabs)/calendar.tsx`):** Dark botanical olive canvas with current month header (Phase 4a calendar & timeline home).
4. **Habits (`src/app/(tabs)/habits.tsx`):** Dark botanical olive canvas with live tracked-habit count (Phase 4a streaks & heatmap home).
5. **More / Workspace (`src/app/(tabs)/more.tsx`):** Dark botanical olive canvas with a 2×2 earthy color-coded tile grid (Projects, Completed, Trash, Local Storage/Version) built from live SQLite counts.
6. **New / Edit Task (`src/app/task/new.tsx`, `src/app/task/[id].tsx`):** Warm cream editorial detail screen with circular `<` back button, large serif title input, sand/pebble pill selectors for Schedule/Time/Priority, and full-width pill CTA at the bottom.

---

## 4. Typography & UI/UX Pro Max Quality Standards

- **Editorial pairing:** Bold display serif (`Georgia` on iOS, native `serif` on Android) for greetings, screen headers, card titles, and primary metrics; crisp system sans-serif for eyebrows, notes, timestamps, and pills.
- **Touch targets:** Every interactive control must be at least **`48dp x 48dp`**.
- **Accessibility:** WCAG AA contrast (`>= 4.5:1` for body text, `>= 3:1` for large text/icons), explicit `accessibilityLabel` and `accessibilityRole` on every control, zero raw emojis as primary UI chrome.
- **Zero fake data:** Every metric and list comes strictly from live SQLite repositories or native device APIs.

---

## 5. Native Smooth Scrolling & Motion Rules

- **No web-only scroll libraries:** Do NOT install or use `lenis` (it targets browser DOM scroll containers and does not work on native React Native Android views).
- **Native 60/120fps scrolling stack:**
  - Use **`@shopify/flash-list`** for long task lists and native `ScrollView` / `SectionList`.
  - Use **`react-native-reanimated`** for layout springs (`LinearTransition.springify()`) and completion transitions.
  - Use **`react-native-gesture-handler`** (`ReanimatedSwipeable`) for 60fps swipe-to-complete / swipe-to-delete.
  - Pair meaningful interactions with subtle **`expo-haptics`** feedback.
