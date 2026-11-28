import {
  BookOpen,
  Briefcase,
  Code2,
  Dumbbell,
  Folder,
  Heart,
  Home,
  Inbox,
  ShoppingBag,
  Sparkles,
  Target,
  Wallet,
  type LucideIcon,
} from 'lucide-react-native';
import React from 'react';

const ICON_MAP: Record<string, LucideIcon> = {
  inbox: Inbox,
  folder: Folder,
  briefcase: Briefcase,
  'book-open': BookOpen,
  home: Home,
  heart: Heart,
  dumbbell: Dumbbell,
  code: Code2,
  'shopping-bag': ShoppingBag,
  sparkles: Sparkles,
  target: Target,
  wallet: Wallet,
};

interface ProjectIconProps {
  name: string;
  color: string;
  size?: number;
  strokeWidth?: number;
}

export function ProjectIcon({
  name,
  color,
  size = 18,
  strokeWidth = 2,
}: ProjectIconProps) {
  const IconComponent = ICON_MAP[name] ?? Folder;
  return <IconComponent color={color} size={size} strokeWidth={strokeWidth} />;
}
