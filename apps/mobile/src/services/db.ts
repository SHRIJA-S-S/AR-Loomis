import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';

export interface SavedDrawing {
  id: string;
  title: string;
  mode: 'loomis' | 'edge' | 'combined';
  createdAt: string;
  thumbnail?: string; // base64 or data URL
  stepIndex?: number;
  detailLevel?: number;
  notes?: string;
}

const STORAGE_KEY = '@forma_drawings_v1';
const CONSENT_KEY = '@forma_user_consent_given';

let sqliteDb: any = null;

/**
 * Initializes database storage. Attempts SQLite on native, falls back to AsyncStorage.
 */
export async function initDatabase(): Promise<void> {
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
 * Persists a new drawing. Survives app restarts.
 */
export async function saveDrawing(drawing: SavedDrawing): Promise<void> {
  try {
    if (sqliteDb) {
      await sqliteDb.runAsync(
        `INSERT OR REPLACE INTO drawings (id, title, mode, createdAt, thumbnail, stepIndex, detailLevel, notes)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?);`,
        [
          drawing.id,
          drawing.title,
          drawing.mode,
          drawing.createdAt,
          drawing.thumbnail || '',
          drawing.stepIndex || 0,
          drawing.detailLevel || 0.5,
          drawing.notes || '',
        ]
      );
    }
  } catch (err) {
    console.warn('SQLite save error, saving to AsyncStorage:', err);
  }

  // Always mirror in AsyncStorage for resilient cross-platform storage
  try {
    const existingRaw = await AsyncStorage.getItem(STORAGE_KEY);
    const existing: SavedDrawing[] = existingRaw ? JSON.parse(existingRaw) : [];
    const filtered = existing.filter((d) => d.id !== drawing.id);
    filtered.unshift(drawing);
    await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(filtered));
  } catch (e) {
    console.error('Failed to save drawing to AsyncStorage:', e);
  }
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
      if (rows && rows.length > 0) {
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
 * Deletes a single drawing by ID.
 */
export async function deleteDrawing(id: string): Promise<void> {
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
 * Wipes SQLite tables, clears AsyncStorage, and resets consent.
 */
export async function deleteAllData(): Promise<void> {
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

