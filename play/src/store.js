// The local data store: its version, its migrations, and backup files.
//
// All data of the app is in localStorage, in keys that start with PREFIX.
// RULE: a new version of the app must read the data of each older version.
//   - To add a field: give it a default in the loader. No migration is necessary.
//   - To rename, move or change a key or a field: add a function to MIGRATIONS.
//     Do not change the loaders in a way that drops old data.
// The test "store: the stored formats of schema 1 still load" fails if this rule is broken.
//
// These functions get the storage as a parameter, so the tests can use a fake storage.

export const PREFIX = 'piano-sight-reader.';
export const META_KEY = PREFIX + 'meta';
const BACKUP_PREFIX = PREFIX + 'backup.'; // a copy of the data before a migration or a restore
const DAMAGED_PREFIX = PREFIX + 'damaged.'; // a copy of a value that is not correct JSON
// Data for this device only, such as the microphone calibration. It is not in a backup file,
// and a restore does not change it.
const DEVICE_KEYS = [PREFIX + 'calibration'];

/**
 * One function for each change of the schema. MIGRATIONS[0] changes schema 1 to schema 2.
 * A function gets `data`, an object of key -> stored string, and changes it in place.
 * Data from before this file has no meta key. It is schema 1.
 */
export const MIGRATIONS = [];
export const SCHEMA = MIGRATIONS.length + 1;

const isInternal = (key) => key === META_KEY || DEVICE_KEYS.includes(key) || key.startsWith(BACKUP_PREFIX) || key.startsWith(DAMAGED_PREFIX);

function allKeys(storage) {
  const keys = [];
  for (let i = 0; i < storage.length; i++) {
    const key = storage.key(i);
    if (key?.startsWith(PREFIX)) keys.push(key);
  }
  return keys.sort();
}

/** The data of the app: an object of key -> stored string. Internal keys are not included. */
export function snapshot(storage) {
  const data = {};
  for (const key of allKeys(storage)) if (!isInternal(key)) data[key] = storage.getItem(key);
  return data;
}

function readMeta(storage) {
  try {
    const meta = JSON.parse(storage.getItem(META_KEY));
    return Number.isInteger(meta?.schema) && meta.schema >= 1 ? meta : null;
  } catch {
    return null;
  }
}

// Replace the data in the storage with `data`. Internal keys stay.
function writeData(storage, data) {
  for (const key of Object.keys(snapshot(storage))) if (!(key in data)) storage.removeItem(key);
  for (const [key, value] of Object.entries(data)) if (storage.getItem(key) !== value) storage.setItem(key, value);
}

/**
 * Make the stored data ready for this version of the app. Call this before the app reads data.
 * @returns {{status: 'ok'|'migrated'|'newer'|'failed', from: number, to: number, damaged: string[]}}
 *   newer:  a newer version of the app wrote the data. Do not write. Tell the user to reload.
 *   failed: a migration failed. The data did not change.
 */
export function prepareStore(storage, migrations = MIGRATIONS, day = new Date().toISOString().slice(0, 10)) {
  const to = migrations.length + 1;
  const from = readMeta(storage)?.schema ?? 1;
  const result = { status: 'ok', from, to, damaged: [] };
  if (from > to) return { ...result, status: 'newer' };

  // Keep a copy of each value that is not correct JSON, because the app replaces such a value.
  const data = snapshot(storage);
  for (const [key, value] of Object.entries(data)) {
    try {
      JSON.parse(value);
    } catch {
      storage.setItem(DAMAGED_PREFIX + key.slice(PREFIX.length), value);
      result.damaged.push(key);
    }
  }

  if (from < to) {
    const next = { ...data };
    try {
      for (let v = from; v < to; v++) migrations[v - 1](next);
    } catch {
      return { ...result, status: 'failed' };
    }
    // Keep the data from before the migration. A later migration replaces this copy.
    storage.setItem(BACKUP_PREFIX + 'migration', JSON.stringify({ schema: from, day, data }));
    writeData(storage, next);
    result.status = 'migrated';
  }
  storage.setItem(META_KEY, JSON.stringify({ schema: to, day }));
  return result;
}

/** The contents of a backup file. */
export function exportBackup(storage, time = new Date().toISOString()) {
  return { app: 'pianosaur', format: 1, schema: readMeta(storage)?.schema ?? 1, exported: time, data: snapshot(storage) };
}

/**
 * Replace all data with the data of a backup file. Reload the page after this.
 * The data from before the restore stays in a backup key.
 * @returns {{ok: boolean, error?: string, keys?: number}}
 */
export function importBackup(storage, backup, schema = SCHEMA, day = new Date().toISOString().slice(0, 10)) {
  if (!backup || backup.app !== 'pianosaur' || backup.format !== 1 || !backup.data || typeof backup.data !== 'object') {
    return { ok: false, error: 'This file is not a Pianosaur backup.' };
  }
  if (!Number.isInteger(backup.schema) || backup.schema < 1) return { ok: false, error: 'This file is not a Pianosaur backup.' };
  if (backup.schema > schema) return { ok: false, error: 'This backup is from a newer version of the app. Reload the page, then try again.' };
  const data = {};
  for (const [key, value] of Object.entries(backup.data)) {
    if (typeof value !== 'string' || !key.startsWith(PREFIX) || isInternal(key)) continue;
    data[key] = value;
  }
  if (!Object.keys(data).length) return { ok: false, error: 'This backup has no data.' };
  storage.setItem(BACKUP_PREFIX + 'restore', JSON.stringify({ schema: readMeta(storage)?.schema ?? 1, day, data: snapshot(storage) }));
  writeData(storage, data);
  // The schema of the backup. If it is older, prepareStore() migrates the data at the next start.
  storage.setItem(META_KEY, JSON.stringify({ schema: backup.schema, day }));
  return { ok: true, keys: Object.keys(data).length };
}
