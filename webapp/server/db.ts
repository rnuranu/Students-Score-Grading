import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const DATA_DIR = path.resolve(__dirname, '../data');
export const DB_PATH = path.join(DATA_DIR, 'grades.db');

export interface NsConfigItem {
  key: string;
  label: string;
  weight: number;
  active: boolean;
}

export const DEFAULT_NS_CONFIG: NsConfigItem[] = [
  { key: 'ns1', label: 'NS1 (Pra-ASAS)', weight: 1, active: true },
  { key: 'ns2', label: 'NS2 (Catatan)', weight: 1, active: true },
  { key: 'ns3', label: 'NS3', weight: 0, active: false },
  { key: 'ns4', label: 'NS4', weight: 0, active: false },
  { key: 'ns5', label: 'NS5', weight: 0, active: false },
  { key: 'ns6', label: 'NS6', weight: 0, active: false },
  { key: 'ns7', label: 'NS7', weight: 0, active: false },
  { key: 'ns8', label: 'NS8', weight: 0, active: false },
  { key: 'ns9', label: 'NS9', weight: 0, active: false },
  { key: 'ns10', label: 'NS10', weight: 0, active: false },
];

let dbInstance: DatabaseSync | null = null;

export function getDb(customPath?: string): DatabaseSync {
  if (dbInstance && !customPath) return dbInstance;
  const targetPath = customPath ?? DB_PATH;
  if (targetPath !== ':memory:') {
    fs.mkdirSync(path.dirname(targetPath), { recursive: true });
  }
  const db = new DatabaseSync(targetPath);
  db.exec('PRAGMA foreign_keys = ON;');
  db.exec('PRAGMA journal_mode = WAL;');
  migrate(db);
  if (!customPath) dbInstance = db;
  return db;
}

function migrate(db: DatabaseSync): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS classes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT UNIQUE NOT NULL,
      original_sheet_name TEXT,
      grade_level TEXT NOT NULL,
      subject TEXT DEFAULT 'KKA',
      semester TEXT DEFAULT 'S1 2026/2027',
      kkm REAL DEFAULT 75,
      weight_rerata REAL DEFAULT 3,
      weight_sas REAL DEFAULT 1,
      use_ns3_as_sas INTEGER DEFAULT 1,
      denom_mode TEXT DEFAULT 'fixed',
      sas_mode TEXT DEFAULT 'excel_exact',
      ns_config_json TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS students (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      class_id INTEGER NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
      no_urut INTEGER NOT NULL,
      name TEXT NOT NULL,
      notes TEXT DEFAULT ''
    );

    CREATE TABLE IF NOT EXISTS scores (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
      component TEXT NOT NULL,
      raw_score REAL,
      manual_override REAL,
      source TEXT DEFAULT 'manual',
      status TEXT DEFAULT '',
      updated_at TEXT DEFAULT CURRENT_TIMESTAMP,
      UNIQUE(student_id, component)
    );

    CREATE TABLE IF NOT EXISTS adjustment_rules (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      scope TEXT NOT NULL,
      target_component TEXT NOT NULL,
      mode TEXT NOT NULL DEFAULT 'none',
      min_target REAL DEFAULT 75,
      max_target REAL DEFAULT 96,
      source_min REAL,
      source_max REAL,
      apply_to_empty INTEGER DEFAULT 0,
      active INTEGER DEFAULT 1,
      UNIQUE(scope, target_component)
    );

    CREATE TABLE IF NOT EXISTS app_settings (
      key TEXT PRIMARY KEY,
      value_json TEXT NOT NULL
    );
  `);

  // Safe migration for existing DBs created before sas_mode existed
  const cols = db.prepare('PRAGMA table_info(classes)').all() as Array<{ name: string }>;
  if (!cols.some((c) => c.name === 'sas_mode')) {
    db.exec(`ALTER TABLE classes ADD COLUMN sas_mode TEXT DEFAULT 'excel_exact';`);
    db.exec(`UPDATE classes SET denom_mode = 'fixed', sas_mode = 'excel_exact';`);
  }

  // Safe migration for upgraded adjustment_rules columns
  const adjCols = db.prepare('PRAGMA table_info(adjustment_rules)').all() as Array<{ name: string }>;
  const adjColNames = new Set(adjCols.map((c) => c.name));
  if (!adjColNames.has('mid_target')) {
    db.exec(`ALTER TABLE adjustment_rules ADD COLUMN mid_target REAL DEFAULT 82;`);
  }
  if (!adjColNames.has('boost_points')) {
    db.exec(`ALTER TABLE adjustment_rules ADD COLUMN boost_points REAL DEFAULT 10;`);
  }
  if (!adjColNames.has('never_decrease')) {
    db.exec(`ALTER TABLE adjustment_rules ADD COLUMN never_decrease INTEGER DEFAULT 1;`);
  }
  if (!adjColNames.has('exclude_zero')) {
    db.exec(`ALTER TABLE adjustment_rules ADD COLUMN exclude_zero INTEGER DEFAULT 1;`);
  }
}
