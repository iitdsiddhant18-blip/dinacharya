import { z } from 'zod';

export const MAX_PROJECT_NAME_LENGTH = 60;
export const MAX_TAG_NAME_LENGTH = 40;
export const MAX_CHECKLIST_ITEM_LENGTH = 160;

export const ORGANIZATION_COLOR_SWATCHES = [
  '#7D8871', // Sage Olive
  '#74B49B', // Botanical Mint
  '#FF5D22', // Vibrant Tangerine
  '#62685B', // Charcoal Taupe
  '#484F42', // Deep Olive
  '#B87D4B', // Warm Terracotta
  '#5A7D8C', // Slate Teal
  '#8C6B7A', // Muted Plum
] as const;

export const PROJECT_ICON_NAMES = [
  'inbox',
  'folder',
  'briefcase',
  'book-open',
  'home',
  'heart',
  'dumbbell',
  'code',
  'shopping-bag',
  'sparkles',
  'target',
  'wallet',
] as const;

export type ProjectIconName = (typeof PROJECT_ICON_NAMES)[number];

export const projectFormSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, 'Project name is required')
    .max(
      MAX_PROJECT_NAME_LENGTH,
      `Project name cannot exceed ${MAX_PROJECT_NAME_LENGTH} characters`
    ),
  color: z
    .string()
    .regex(/^#[0-9A-Fa-f]{6}$/, 'Color must be a valid 6-digit hex code'),
  icon: z.string().trim().min(1, 'Project icon is required'),
});

export type ProjectFormValues = z.infer<typeof projectFormSchema>;

export const tagFormSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, 'Tag name is required')
    .max(MAX_TAG_NAME_LENGTH, `Tag name cannot exceed ${MAX_TAG_NAME_LENGTH} characters`),
  color: z
    .string()
    .regex(/^#[0-9A-Fa-f]{6}$/, 'Color must be a valid 6-digit hex code'),
});

export type TagFormValues = z.infer<typeof tagFormSchema>;

export const checklistItemSchema = z.object({
  text: z
    .string()
    .trim()
    .min(1, 'Checklist item cannot be empty')
    .max(
      MAX_CHECKLIST_ITEM_LENGTH,
      `Checklist item cannot exceed ${MAX_CHECKLIST_ITEM_LENGTH} characters`
    ),
});
