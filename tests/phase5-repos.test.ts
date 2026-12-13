/**
 * @jest-environment node
 */
import fs from 'node:fs';
import path from 'node:path';
import { drizzle } from 'drizzle-orm/sql-js';
import initSqlJs from 'sql.js';
import * as schema from '@/db/schema';
import { seedDefaults } from '@/db/seed';
import type { DinacharyaDb } from '@/db/types';
import {
  createAttachmentRepo,
  MAX_ATTACHMENT_BYTES,
} from '@/repositories/attachment-repo';
import { createLocationRepo } from '@/repositories/location-repo';
import { createTaskRepo } from '@/repositories/task-repo';
import { parseVoiceTaskTranscript } from '@/services/voice-share-service';
import { buildTodayWidgetSnapshot } from '@/services/widget-snapshot-service';

const FIXED_NOW = new Date(2026, 11, 13, 15, 0, 0, 0).getTime(); // Sun Dec 13 2026 15:00 local

async function createMigratedTestDb(): Promise<{ db: DinacharyaDb; close: () => void }> {
  const SQL = await initSqlJs();
  const sqlDb = new SQL.Database();
  sqlDb.run('PRAGMA foreign_keys = ON;');

  const drizzleDir = path.join(process.cwd(), 'drizzle');
  const migrationFiles = fs
    .readdirSync(drizzleDir)
    .filter((f) => f.endsWith('.sql'))
    .sort();

  for (const file of migrationFiles) {
    const rawSql = fs.readFileSync(path.join(drizzleDir, file), 'utf8');
    const statements = rawSql
      .split('--> statement-breakpoint')
      .map((s) => s.trim())
      .filter(Boolean);
    for (const stmt of statements) {
      sqlDb.run(stmt);
    }
  }

  const db = drizzle(sqlDb, { schema }) as unknown as DinacharyaDb;
  seedDefaults(db, FIXED_NOW);
  return { db, close: () => sqlDb.close() };
}

describe('Part 5a: LocationRepo & AttachmentRepo (real SQLite)', () => {
  let db: DinacharyaDb;
  let close: () => void;

  beforeEach(async () => {
    const ctx = await createMigratedTestDb();
    db = ctx.db;
    close = ctx.close;
  });

  afterEach(() => {
    close();
  });

  // 1. Happy path: LocationRepo.create and update persist coordinates, radius & metadata
  it('persists created and updated locations cleanly with coordinates, radius, and address metadata', () => {
    const locationRepo = createLocationRepo(db);
    const created = locationRepo.create(
      {
        name: '  Campus Library  ',
        address: 'Bengaluru',
        latitude: 12.9716,
        longitude: 77.5946,
        radiusMeters: 250,
      },
      FIXED_NOW
    );

    expect(created.name).toBe('Campus Library');
    expect(created.lat).toBeCloseTo(12.9716, 4);
    expect(created.lng).toBeCloseTo(77.5946, 4);
    expect(created.radiusM).toBe(250);
    expect(locationRepo.getMeta(created.id).address).toBe('Bengaluru');

    const updated = locationRepo.update(
      created.id,
      { name: 'Central Library', radiusMeters: 400 },
      FIXED_NOW + 1000
    );
    expect(updated.name).toBe('Central Library');
    expect(updated.radiusM).toBe(400);
    expect(locationRepo.listActive()).toHaveLength(1);
    expect(locationRepo.getById(created.id)?.radiusM).toBe(400);
  });

  // 2. Happy path: linking a task to a saved location persists in SQLite
  it('links a task to a saved location cleanly via LocationRepo.setTaskLocation', () => {
    const taskRepo = createTaskRepo(db);
    const locationRepo = createLocationRepo(db);

    const loc = locationRepo.create(
      { name: 'Home', latitude: 12.9, longitude: 77.6, radiusMeters: 150 },
      FIXED_NOW
    );
    const task = taskRepo.create({ title: 'Water terrace garden' }, FIXED_NOW);

    const linked = locationRepo.setTaskLocation(task.id, loc.id, FIXED_NOW + 500);
    expect(linked.locationId).toBe(loc.id);
    expect(taskRepo.getById(task.id)?.locationId).toBe(loc.id);
  });

  // 3. Happy path: soft-deleting a location clears tasks.locationId cleanly
  it('clears tasks.locationId to null when soft-deleting a location without deleting linked tasks', () => {
    const taskRepo = createTaskRepo(db);
    const locationRepo = createLocationRepo(db);

    const loc = locationRepo.create(
      { name: 'Gym', latitude: 12.95, longitude: 77.62, radiusMeters: 120 },
      FIXED_NOW
    );
    const task = taskRepo.create({ title: 'Bring resistance bands' }, FIXED_NOW);
    locationRepo.setTaskLocation(task.id, loc.id, FIXED_NOW + 100);

    locationRepo.softDelete(loc.id, FIXED_NOW + 1000);

    expect(locationRepo.getById(loc.id)).toBeUndefined();
    expect(locationRepo.listActive()).toEqual([]);

    const taskAfter = taskRepo.getById(task.id);
    expect(taskAfter).toBeDefined();
    expect(taskAfter?.locationId).toBeNull();
  });

  // 4. Happy path: AttachmentRepo.create stores image, document ('file'), and audio attachments in order
  it('persists image, document, and audio attachments linked to a task and lists them chronologically', () => {
    const taskRepo = createTaskRepo(db);
    const attachmentRepo = createAttachmentRepo(db);

    const task = taskRepo.create({ title: 'Prepare seminar slides' }, FIXED_NOW);

    const img = attachmentRepo.create(
      {
        taskId: task.id,
        type: 'image',
        uri: 'file:///cache/diagram.png',
        fileName: 'diagram.png',
        mimeType: 'image/png',
        sizeBytes: 120_000,
      },
      FIXED_NOW + 100
    );
    const doc = attachmentRepo.create(
      {
        taskId: task.id,
        type: 'document',
        uri: 'file:///docs/outline.pdf',
        fileName: 'outline.pdf',
        mimeType: 'application/pdf',
        sizeBytes: 450_000,
      },
      FIXED_NOW + 200
    );
    const audio = attachmentRepo.create(
      {
        taskId: task.id,
        type: 'audio',
        uri: 'file:///audio/voice-note.m4a',
        fileName: 'voice-note.m4a',
        mimeType: 'audio/mp4',
        sizeBytes: 310_000,
      },
      FIXED_NOW + 300
    );

    expect(img.type).toBe('image');
    expect(doc.type).toBe('file');
    expect(audio.type).toBe('audio');

    const listed = attachmentRepo.listByTask(task.id);
    expect(listed.map((a) => a.name)).toEqual([
      'diagram.png',
      'outline.pdf',
      'voice-note.m4a',
    ]);
    expect(attachmentRepo.countByTask(task.id)).toBe(3);
  });

  // 5. Happy path: AttachmentRepo.softDelete removes from active list & decrements count
  it('soft-deletes an attachment and decrements task attachment count', () => {
    const taskRepo = createTaskRepo(db);
    const attachmentRepo = createAttachmentRepo(db);

    const task = taskRepo.create({ title: 'Audit receipts' }, FIXED_NOW);
    const first = attachmentRepo.create(
      {
        taskId: task.id,
        type: 'image',
        uri: 'file:///img/r1.jpg',
        fileName: 'r1.jpg',
        sizeBytes: 1024,
      },
      FIXED_NOW + 10
    );
    const second = attachmentRepo.create(
      {
        taskId: task.id,
        type: 'file',
        uri: 'file:///docs/r2.pdf',
        fileName: 'r2.pdf',
        sizeBytes: 2048,
      },
      FIXED_NOW + 20
    );

    const deleted = attachmentRepo.softDelete(first.id, FIXED_NOW + 500);
    expect(deleted.deletedAt).toBe(FIXED_NOW + 500);
    expect(attachmentRepo.countByTask(task.id)).toBe(1);
    expect(attachmentRepo.listByTask(task.id).map((a) => a.id)).toEqual([
      second.id,
    ]);
  });

  // 6. Happy path: LocationRepo.getTriggerMode persists enter/exit/both cleanly
  it('persists and retrieves geofence triggerMode across create and update', () => {
    const locationRepo = createLocationRepo(db);
    const home = locationRepo.create(
      {
        name: 'Home',
        latitude: 12.97,
        longitude: 77.59,
        triggerMode: 'exit',
      },
      FIXED_NOW
    );
    expect(locationRepo.getTriggerMode(home.id)).toBe('exit');

    locationRepo.update(home.id, { triggerMode: 'both' }, FIXED_NOW + 100);
    expect(locationRepo.getTriggerMode(home.id)).toBe('both');
  });

  // 7. Happy path: voice draft saved via TaskRepo & linked via LocationRepo appears in widget snapshot
  it('integrates voice-captured tasks persisted to SQLite into TodayWidgetSnapshot', () => {
    const taskRepo = createTaskRepo(db);
    const locationRepo = createLocationRepo(db);

    const pharmacy = locationRepo.create(
      { name: 'Pharmacy', latitude: 12.98, longitude: 77.6, triggerMode: 'enter' },
      FIXED_NOW
    );

    const draft = parseVoiceTaskTranscript(
      'Hey Dinacharya, remind me to pick up vitamins today at 7pm !high',
      { referenceMs: FIXED_NOW }
    );
    const created = taskRepo.create(
      {
        title: draft.title,
        dueAt: draft.dueAt,
        hasTime: draft.hasTime,
        priority: draft.priority,
      },
      FIXED_NOW
    );
    locationRepo.setTaskLocation(created.id, pharmacy.id, FIXED_NOW);

    const snapshot = buildTodayWidgetSnapshot(taskRepo.listAllActive(), FIXED_NOW, 5);
    expect(snapshot.openCount).toBe(1);
    expect(snapshot.topTasks[0].title).toBe('pick up vitamins');
    expect(snapshot.topTasks[0].priority).toBe(3);
  });

  // 8. Negative guardrail: LocationRepo.create rejects invalid names, coordinates & radii
  it('rejects empty/oversized location names, invalid coordinates, and out-of-range radii', () => {
    const locationRepo = createLocationRepo(db);
    expect(() =>
      locationRepo.create({ name: '   ', latitude: 12, longitude: 77 })
    ).toThrow();
    expect(() =>
      locationRepo.create({ name: 'x'.repeat(81), latitude: 12, longitude: 77 })
    ).toThrow();
    expect(() =>
      locationRepo.create({ name: 'Invalid Lat', latitude: 91, longitude: 77 })
    ).toThrow();
    expect(() =>
      locationRepo.create({
        name: 'Tiny Radius',
        latitude: 12,
        longitude: 77,
        radiusMeters: 49,
      })
    ).toThrow();
    expect(() =>
      locationRepo.create({
        name: 'Huge Radius',
        latitude: 12,
        longitude: 77,
        radiusMeters: 5001,
      })
    ).toThrow();
  });

  // 9. Negative guardrail: LocationRepo.softDelete throws on missing or already deleted locations
  it('throws Location not found when soft-deleting unknown or already-deleted locations', () => {
    const locationRepo = createLocationRepo(db);
    expect(() => locationRepo.softDelete('missing-loc')).toThrow(
      'Location not found'
    );

    const loc = locationRepo.create(
      { name: 'Office', latitude: 12.9, longitude: 77.6 },
      FIXED_NOW
    );
    locationRepo.softDelete(loc.id, FIXED_NOW + 100);
    expect(() => locationRepo.softDelete(loc.id, FIXED_NOW + 200)).toThrow(
      'Location not found'
    );
  });

  // 10. Negative guardrail: AttachmentRepo.create rejects non-existent or soft-deleted taskId
  it('rejects attaching files to missing or soft-deleted tasks', () => {
    const taskRepo = createTaskRepo(db);
    const attachmentRepo = createAttachmentRepo(db);

    expect(() =>
      attachmentRepo.create({
        taskId: 'non-existent',
        type: 'image',
        uri: 'file:///x.jpg',
        fileName: 'x.jpg',
        sizeBytes: 100,
      })
    ).toThrow('Task not found');

    const deletedTask = taskRepo.create({ title: 'Will delete' }, FIXED_NOW);
    taskRepo.softDelete(deletedTask.id, FIXED_NOW + 10);

    expect(() =>
      attachmentRepo.create({
        taskId: deletedTask.id,
        type: 'file',
        uri: 'file:///y.pdf',
        fileName: 'y.pdf',
        sizeBytes: 100,
      })
    ).toThrow('Task not found');
  });

  // 11. Negative guardrail: AttachmentRepo.create enforces URI, fileName, and 25 MB ceiling
  it('rejects empty URI, empty fileName, zero size, and attachments exceeding MAX_ATTACHMENT_BYTES (25 MB)', () => {
    const taskRepo = createTaskRepo(db);
    const attachmentRepo = createAttachmentRepo(db);
    const task = taskRepo.create({ title: 'Upload deliverable' }, FIXED_NOW);

    expect(() =>
      attachmentRepo.create({
        taskId: task.id,
        type: 'file',
        uri: '   ',
        fileName: 'doc.pdf',
        sizeBytes: 1024,
      })
    ).toThrow();

    expect(() =>
      attachmentRepo.create({
        taskId: task.id,
        type: 'file',
        uri: 'file:///doc.pdf',
        fileName: '   ',
        sizeBytes: 1024,
      })
    ).toThrow();

    expect(() =>
      attachmentRepo.create({
        taskId: task.id,
        type: 'file',
        uri: 'file:///huge.zip',
        fileName: 'huge.zip',
        sizeBytes: 0,
      })
    ).toThrow();

    expect(() =>
      attachmentRepo.create({
        taskId: task.id,
        type: 'file',
        uri: 'file:///huge.zip',
        fileName: 'huge.zip',
        sizeBytes: MAX_ATTACHMENT_BYTES + 1,
      })
    ).toThrow();
  });

  // 12. Negative guardrail: AttachmentRepo.softDelete throws on unknown or already-deleted IDs
  it('throws Attachment not found when deleting unknown or already-deleted attachments', () => {
    const taskRepo = createTaskRepo(db);
    const attachmentRepo = createAttachmentRepo(db);
    expect(() => attachmentRepo.softDelete('missing-att')).toThrow(
      'Attachment not found'
    );

    const task = taskRepo.create({ title: 'Clip note' }, FIXED_NOW);
    const att = attachmentRepo.create(
      {
        taskId: task.id,
        type: 'audio',
        uri: 'file:///note.m4a',
        fileName: 'note.m4a',
        sizeBytes: 2048,
      },
      FIXED_NOW
    );
    attachmentRepo.softDelete(att.id, FIXED_NOW + 100);
    expect(() => attachmentRepo.softDelete(att.id, FIXED_NOW + 200)).toThrow(
      'Attachment not found'
    );
  });
});
