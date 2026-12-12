// IndexedDB persistence. The schema is versioned: MIGRATIONS[i] upgrades the database from version i
// to i+1, and DB_VERSION is the number of migrations. Never edit a migration that has shipped;
// append a new one instead.
import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import { validateScene, type ValidationResult } from '../model/validate';
import type { Scene } from '../model/types';

export const DB_NAME = 'motion-studio';

export interface SceneRecord {
  id: string;
  name: string;
  updatedAt: number;
  scene: Scene;
}

export interface StudioDB extends DBSchema {
  scenes: {
    key: string;
    value: SceneRecord;
    indexes: { 'by-updated': number };
  };
}

export type StudioDatabase = IDBPDatabase<StudioDB>;

export const MIGRATIONS: ((db: StudioDatabase) => void)[] = [
  // v1: scenes keyed by id, indexed by last-saved time.
  (db) => {
    const store = db.createObjectStore('scenes', { keyPath: 'id' });
    store.createIndex('by-updated', 'updatedAt');
  },
];

export const DB_VERSION = MIGRATIONS.length;

export function openStudio(name: string = DB_NAME): Promise<StudioDatabase> {
  return openDB<StudioDB>(name, DB_VERSION, {
    upgrade(db, oldVersion) {
      for (const migrate of MIGRATIONS.slice(oldVersion)) migrate(db);
    },
  });
}

export async function listScenes(db: StudioDatabase): Promise<{ id: string; name: string; updatedAt: number }[]> {
  const records = await db.getAllFromIndex('scenes', 'by-updated');
  return records
    .map(({ id, name, updatedAt }) => ({ id, name, updatedAt }))
    .sort((a, b) => b.updatedAt - a.updatedAt);
}

/** Stores a scene. The scene is validated first so bad data never reaches the database. */
export async function saveScene(db: StudioDatabase, scene: Scene): Promise<void> {
  const checked = validateScene(scene);
  if (!checked.ok) throw new Error(`Refusing to save an invalid scene: ${checked.errors.join('; ')}`);
  await db.put('scenes', { id: scene.id, name: scene.name, updatedAt: Date.now(), scene: checked.scene });
}

/** Loads and re-validates a stored scene. Returns null when the id is unknown. */
export async function loadScene(db: StudioDatabase, id: string): Promise<ValidationResult | null> {
  const record = await db.get('scenes', id);
  return record ? validateScene(record.scene) : null;
}

export async function deleteScene(db: StudioDatabase, id: string): Promise<void> {
  await db.delete('scenes', id);
}

/** Replaces every stored scene with the given samples. */
export async function resetToSamples(db: StudioDatabase, samples: Scene[]): Promise<void> {
  const tx = db.transaction('scenes', 'readwrite');
  await tx.store.clear();
  for (const scene of samples) {
    await tx.store.put({ id: scene.id, name: scene.name, updatedAt: Date.now(), scene });
  }
  await tx.done;
}
