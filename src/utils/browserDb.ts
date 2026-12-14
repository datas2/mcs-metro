import type {
  CityPreset,
  GameNetworkSave,
  LineMode,
  ModeOperatingSchedule,
  Station,
  TariffConfig,
  TransitLine,
} from '../../shared/types';

const DB_NAME = 'mcs-metro-db';
const DB_VERSION = 1;

const STORE_SAVES = 'saves';
const STORE_AUTOSAVE = 'autosave';
const STORE_HISTORY = 'history';
const STORE_CITY_CACHE = 'cityCache';

export interface AutosaveRecord extends GameNetworkSave {
  cityPreset?: CityPreset;
  yearMinutes?: number;
}

export interface PersistedHistoryRecord {
  id: string; // 'active'
  undoStack: unknown[];
  redoStack: unknown[];
  updatedAt: string;
}

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB is not available in this browser.'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_SAVES)) {
        db.createObjectStore(STORE_SAVES, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_AUTOSAVE)) {
        db.createObjectStore(STORE_AUTOSAVE, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_HISTORY)) {
        db.createObjectStore(STORE_HISTORY, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_CITY_CACHE)) {
        db.createObjectStore(STORE_CITY_CACHE, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Failed to open IndexedDB.'));
  });
}

async function withStore<T>(
  storeName: string,
  mode: IDBTransactionMode,
  fn: (store: IDBObjectStore) => IDBRequest<T>
): Promise<T> {
  const db = await openDatabase();
  return new Promise<T>((resolve, reject) => {
    const tx = db.transaction(storeName, mode);
    const store = tx.objectStore(storeName);
    const req = fn(store);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error(`IndexedDB error on ${storeName}`));
    tx.oncomplete = () => db.close();
  });
}

export async function listSavedGamesFromDb(): Promise<GameNetworkSave[]> {
  try {
    const all = await withStore<GameNetworkSave[]>(STORE_SAVES, 'readonly', (s) =>
      s.getAll()
    );
    return (all ?? []).sort((a, b) =>
      (b.updatedAt ?? '').localeCompare(a.updatedAt ?? '')
    );
  } catch {
    return [];
  }
}

export async function saveGameToDb(save: GameNetworkSave): Promise<void> {
  await withStore(STORE_SAVES, 'readwrite', (s) => s.put(save));
}

export async function deleteSavedGameFromDb(id: string): Promise<void> {
  await withStore(STORE_SAVES, 'readwrite', (s) => s.delete(id));
}

export async function saveAutosaveToDb(record: {
  id?: string;
  city: CityPreset;
  center: [number, number];
  zoom: number;
  budgetMillions: number;
  stations: Station[];
  lines: TransitLine[];
  tariffConfig: TariffConfig;
  operatingSchedules: Record<LineMode, ModeOperatingSchedule>;
}): Promise<void> {
  const payload: AutosaveRecord = {
    id: 'current-autosave',
    name: `${record.city.name} (${record.lines.length}L / ${record.stations.length}S)`,
    cityId: record.city.id,
    cityName: record.city.name,
    cityPreset: record.city,
    center: record.center,
    zoom: record.zoom,
    budgetMillions: record.budgetMillions,
    stations: record.stations,
    lines: record.lines,
    tariffConfig: record.tariffConfig,
    operatingSchedules: record.operatingSchedules,
    updatedAt: new Date().toISOString(),
  };
  await withStore(STORE_AUTOSAVE, 'readwrite', (s) => s.put(payload));
}

export async function loadAutosaveFromDb(): Promise<AutosaveRecord | null> {
  try {
    const rec = await withStore<AutosaveRecord | undefined>(
      STORE_AUTOSAVE,
      'readonly',
      (s) => s.get('current-autosave')
    );
    return rec ?? null;
  } catch {
    return null;
  }
}

export async function clearAutosaveFromDb(): Promise<void> {
  try {
    await withStore(STORE_AUTOSAVE, 'readwrite', (s) => s.delete('current-autosave'));
  } catch {
    // Ignore cleanup errors
  }
}

export async function saveUndoHistoryToDb(
  undoStack: unknown[],
  redoStack: unknown[]
): Promise<void> {
  try {
    const rec: PersistedHistoryRecord = {
      id: 'active',
      undoStack,
      redoStack,
      updatedAt: new Date().toISOString(),
    };
    await withStore(STORE_HISTORY, 'readwrite', (s) => s.put(rec));
  } catch {
    // Ignore persistence errors
  }
}

export async function loadUndoHistoryFromDb(): Promise<{
  undoStack: unknown[];
  redoStack: unknown[];
} | null> {
  try {
    const rec = await withStore<PersistedHistoryRecord | undefined>(
      STORE_HISTORY,
      'readonly',
      (s) => s.get('active')
    );
    if (!rec) return null;
    return {
      undoStack: Array.isArray(rec.undoStack) ? rec.undoStack : [],
      redoStack: Array.isArray(rec.redoStack) ? rec.redoStack : [],
    };
  } catch {
    return null;
  }
}

export async function cacheCustomCityInDb(city: CityPreset): Promise<void> {
  try {
    await withStore(STORE_CITY_CACHE, 'readwrite', (s) => s.put(city));
  } catch {
    // Ignore cache errors
  }
}

export async function getCachedCustomCitiesFromDb(): Promise<CityPreset[]> {
  try {
    return (
      (await withStore<CityPreset[]>(STORE_CITY_CACHE, 'readonly', (s) => s.getAll())) ??
      []
    );
  } catch {
    return [];
  }
}
