import type { Href } from 'expo-router';
import {
  CalendarDays,
  CalendarRange,
  CheckCircle2,
  Flame,
  LayoutGrid,
  type LucideIcon,
} from 'lucide-react-native';

export interface DockTabItem {
  name: 'today' | 'upcoming' | 'calendar' | 'habits' | 'more';
  href: Href;
  label: string;
  Icon: LucideIcon;
}

export const DOCK_TABS: readonly DockTabItem[] = [
  { name: 'today', href: '/(tabs)/today', label: 'Today', Icon: CheckCircle2 },
  { name: 'upcoming', href: '/(tabs)/upcoming', label: 'Plan', Icon: CalendarRange },
  { name: 'calendar', href: '/(tabs)/calendar', label: 'Calendar', Icon: CalendarDays },
  { name: 'habits', href: '/(tabs)/habits', label: 'Habits', Icon: Flame },
  { name: 'more', href: '/(tabs)/more', label: 'More', Icon: LayoutGrid },
] as const;
