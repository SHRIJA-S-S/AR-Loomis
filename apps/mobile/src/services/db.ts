import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';
import { Directory, File, Paths } from 'expo-file-system';

export interface SavedDrawing {
  id: string;
  title: string;
  mode: 'loomis' | 'edge' | 'combined';
  createdAt: string;
  imagePath?: string; // Local file path in app storage (never raw bitmaps in DB)
  thumbnail?: string; // Small icon path or relative URI
  stepIndex?: number;
  detailLevel?: number;
  notes?: string;
}

const STORAGE_KEY = '@forma_drawings_v1';
const CONSENT_KEY = '@forma_user_consent_given';

let sqliteDb: any = null;

function getDrawingsDirectory(): Directory | null {
  if (Platform.OS === 'web') return null;
  try {
    return new Directory(Paths.document, 'forma_drawings');
  } catch {
    return null;
  }
}

/**
 * Ensures the app storage drawings directory exists on disk.
 */
async function ensureDrawingsDirExists(): Promise<void> {
  const dir = getDrawingsDirectory();
  if (!dir) return;
  try {
    if (!dir.exists) {
      dir.create({ intermediates: true, idempotent: true });
    }
  } catch (err) {
    console.warn('[DB] Failed to create drawings directory:', err);
  }
}

/**
 * Initializes database storage. Creates table storing only paths & metadata.
 */
export async function initDatabase(): Promise<void> {
  await ensureDrawingsDirExists();

  if (Platform.OS !== 'web') {
    try {
      const SQLite = require('expo-sqlite');
      if (SQLite && SQLite.openDatabaseAsync) {
        sqliteDb = await SQLite.openDatabaseAsync('forma.db');
        await sqliteDb.execAsync(`
          CREATE TABLE IF NOT EXISTS drawings (
            id TEXT PRIMARY KEY NOT NULL,
            title TEXT NOT NULL,
            mode TEXT NOT NULL,
            createdAt TEXT NOT NULL,
            imagePath TEXT,
            thumbnail TEXT,
            stepIndex INTEGER,
            detailLevel REAL,
            notes TEXT
          );
        `);
        return;
      }
    } catch (err) {
      console.warn('SQLite init fallback to AsyncStorage:', err);
    }
  }
}

/**
 * Persists drawing metadata in SQLite and writes any image payload/source to app storage on disk.
 */
export async function saveDrawing(
  drawing: SavedDrawing,
  rawImageData?: string
): Promise<SavedDrawing> {
  let resolvedImagePath = drawing.imagePath || '';

  // Store image as a file in app storage rather than inside SQLite
  if (Platform.OS !== 'web') {
    const dir = getDrawingsDirectory();
    if (dir) {
      try {
        await ensureDrawingsDirExists();
        const destFile = new File(dir, `${drawing.id}.jpg`);

        if (rawImageData) {
          const cleanData = rawImageData.replace(/^data:image\/[a-zA-Z]+;base64,/, '');
          destFile.write(cleanData, { encoding: 'base64' });
          resolvedImagePath = destFile.uri;
        } else if (resolvedImagePath && resolvedImagePath !== destFile.uri) {
          // Copy source photo into managed app storage directory so deletions & backups are isolated
          const srcFile = new File(resolvedImagePath);
          if (srcFile.exists) {
            await srcFile.copy(destFile);
            resolvedImagePath = destFile.uri;
          }
        }
      } catch (e) {
        console.warn('[DB] Could not write/copy image file to app storage:', e);
      }
    }
  }

  const record: SavedDrawing = {
    ...drawing,
    imagePath: resolvedImagePath,
  };

  try {
    if (sqliteDb) {
      await sqliteDb.runAsync(
        `INSERT OR REPLACE INTO drawings (id, title, mode, createdAt, imagePath, thumbnail, stepIndex, detailLevel, notes)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?);`,
        [
          record.id,
          record.title,
          record.mode,
          record.createdAt,
          record.imagePath || '',
          record.thumbnail || '',
          record.stepIndex || 0,
          record.detailLevel || 0.5,
          record.notes || '',
        ]
      );
    }
  } catch (err) {
    console.warn('SQLite save error, saving to AsyncStorage:', err);
  }

  // Mirror metadata in AsyncStorage
  try {
    const existingRaw = await AsyncStorage.getItem(STORAGE_KEY);
    const existing: SavedDrawing[] = existingRaw ? JSON.parse(existingRaw) : [];
    const filtered = existing.filter((d) => d.id !== record.id);
    filtered.unshift(record);
    await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(filtered));
  } catch (e) {
    console.error('Failed to save drawing metadata to AsyncStorage:', e);
  }

  return record;
}

/**
 * Retrieves all saved drawings.
 */
export async function getDrawings(): Promise<SavedDrawing[]> {
  // Try SQLite first
  if (sqliteDb) {
    try {
      const rows = await sqliteDb.getAllAsync(
        'SELECT * FROM drawings ORDER BY createdAt DESC;'
      );
      if (Array.isArray(rows)) {
        return rows as SavedDrawing[];
      }
    } catch (err) {
      console.warn('SQLite fetch error, using AsyncStorage fallback:', err);
    }
  }

  try {
    const raw = await AsyncStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch (e) {
    console.error('Failed to read drawings from AsyncStorage:', e);
    return [];
  }
}

/**
 * Deletes a single drawing by ID (removes both disk file and DB metadata).
 */
export async function deleteDrawing(id: string): Promise<void> {
  if (Platform.OS !== 'web') {
    const dir = getDrawingsDirectory();
    if (dir) {
      try {
        const diskFile = new File(dir, `${id}.jpg`);
        if (diskFile.exists) {
          diskFile.delete();
        }
      } catch (e) {
        console.warn('[DB] Could not delete drawing image file:', e);
      }
    }
  }

  if (sqliteDb) {
    try {
      await sqliteDb.runAsync('DELETE FROM drawings WHERE id = ?;', [id]);
    } catch (err) {
      console.warn('SQLite delete error:', err);
    }
  }

  try {
    const raw = await AsyncStorage.getItem(STORAGE_KEY);
    if (raw) {
      const items: SavedDrawing[] = JSON.parse(raw);
      const filtered = items.filter((d) => d.id !== id);
      await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(filtered));
    }
  } catch (e) {
    console.error('AsyncStorage delete error:', e);
  }
}

/**
 * "Delete all my data" requirement:
 * Wipes SQLite tables, deletes saved drawing files on disk, clears AsyncStorage, and resets consent.
 */
export async function deleteAllData(): Promise<void> {
  if (Platform.OS !== 'web') {
    const dir = getDrawingsDirectory();
    if (dir && dir.exists) {
      try {
        dir.delete();
      } catch (e) {
        console.warn('[DB] Could not delete drawings directory:', e);
      }
    }
  }

  if (sqliteDb) {
    try {
      await sqliteDb.execAsync('DELETE FROM drawings;');
    } catch (err) {
      console.warn('SQLite wipe error:', err);
    }
  }

  await AsyncStorage.removeItem(STORAGE_KEY);
  await AsyncStorage.removeItem(CONSENT_KEY);
}

/**
 * Consent persistence helpers
 */
export async function hasGivenConsent(): Promise<boolean> {
  try {
    const val = await AsyncStorage.getItem(CONSENT_KEY);
    return val === 'true';
  } catch {
    return false;
  }
}

export async function setConsentGiven(): Promise<void> {
  try {
    await AsyncStorage.setItem(CONSENT_KEY, 'true');
  } catch (e) {
    console.error('Failed to set consent:', e);
  }
}

export async function runSqliteSelfTest(): Promise<{
  ok: boolean;
  detail: string;
  ms: number;
}> {
  const t0 = Date.now();
  const testId = '__diag_self_test__';
  try {
    if (!sqliteDb && Platform.OS !== 'web') {
      await initDatabase();
    }
    if (sqliteDb) {
      await sqliteDb.runAsync(
        `INSERT OR REPLACE INTO drawings (id, title, mode, createdAt, imagePath, thumbnail, stepIndex, detailLevel, notes)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?);`,
        [testId, 'DiagTest', 'loomis', new Date().toISOString(), '', '', 0, 0.5, 'diag']
      );
      const rows = await sqliteDb.getAllAsync(
        'SELECT id, title FROM drawings WHERE id = ?;',
        [testId]
      );
      await sqliteDb.runAsync('DELETE FROM drawings WHERE id = ?;', [testId]);
      const matched = Array.isArray(rows) && rows.length === 1 && rows[0]?.title === 'DiagTest';
      return {
        ok: matched,
        detail: matched ? 'PASS (expo-sqlite rw+del)' : 'FAIL (row mismatch)',
        ms: Date.now() - t0,
      };
    }

    // Web / AsyncStorage fallback check
    const key = '@forma_diag_sqlite_probe';
    await AsyncStorage.setItem(key, testId);
    const val = await AsyncStorage.getItem(key);
    await AsyncStorage.removeItem(key);
    return {
      ok: val === testId,
      detail: val === testId ? 'PASS (web AsyncStorage fallback)' : 'FAIL (readback mismatch)',
      ms: Date.now() - t0,
    };
  } catch (err: any) {
    return {
      ok: false,
      detail: `FAIL (${err?.message || 'sqlite error'})`,
      ms: Date.now() - t0,
    };
  }
}

export async function runFileStorageSelfTest(): Promise<{
  ok: boolean;
  detail: string;
  ms: number;
}> {
  const t0 = Date.now();
  const marker = `forma-diag-${Date.now()}`;
  try {
    if (Platform.OS === 'web') {
      const key = '@forma_diag_file_probe';
      await AsyncStorage.setItem(key, marker);
      const read = await AsyncStorage.getItem(key);
      await AsyncStorage.removeItem(key);
      return {
        ok: read === marker,
        detail: read === marker ? 'PASS (web storage)' : 'FAIL (web mismatch)',
        ms: Date.now() - t0,
      };
    }
    const dir = getDrawingsDirectory();
    if (!dir) {
      return { ok: false, detail: 'FAIL (no app storage dir)', ms: Date.now() - t0 };
    }
    await ensureDrawingsDirExists();
    const probe = new File(dir, '__diag_probe.txt');
    probe.write(marker);
    const read = await probe.text();
    if (probe.exists) {
      probe.delete();
    }
    return {
      ok: read === marker,
      detail: read === marker ? 'PASS (File rw+del)' : 'FAIL (content mismatch)',
      ms: Date.now() - t0,
    };
  } catch (err: any) {
    return {
      ok: false,
      detail: `FAIL (${err?.message || 'file error'})`,
      ms: Date.now() - t0,
    };
  }
}
