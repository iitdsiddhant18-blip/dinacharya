import {
  BookOpen,
  Brain,
  Code2,
  Droplets,
  Dumbbell,
  Flame,
  Footprints,
  Heart,
  Leaf,
  Moon,
  Sparkles,
  Sun,
  type LucideIcon,
} from 'lucide-react-native';
import React from 'react';

const HABIT_ICON_MAP: Record<string, LucideIcon> = {
  flame: Flame,
  droplets: Droplets,
  dumbbell: Dumbbell,
  'book-open': BookOpen,
  brain: Brain,
  moon: Moon,
  sun: Sun,
  footprints: Footprints,
  heart: Heart,
  code: Code2,
  leaf: Leaf,
  sparkles: Sparkles,
};

interface HabitIconProps {
  name: string;
  color: string;
  size?: number;
  strokeWidth?: number;
}

export function HabitIcon({
  name,
  color,
  size = 18,
  strokeWidth = 2,
}: HabitIconProps) {
  const IconComponent = HABIT_ICON_MAP[name] ?? Flame;
  return <IconComponent color={color} size={size} strokeWidth={strokeWidth} />;
}
