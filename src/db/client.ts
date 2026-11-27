import { drizzle } from 'drizzle-orm/expo-sqlite';
import { openDatabaseSync } from 'expo-sqlite';
import * as schema from './schema';
import type { DinacharyaDb } from './types';

export const DATABASE_NAME = 'dinacharya.db';

export const expoDb = openDatabaseSync(DATABASE_NAME, {
  enableChangeListener: true,
});

expoDb.execSync('PRAGMA foreign_keys = ON;');

export const db: DinacharyaDb = drizzle(expoDb, { schema });
