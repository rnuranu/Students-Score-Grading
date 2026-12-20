import type { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import * as XLSX from 'xlsx';
import { DEFAULT_NS_CONFIG } from './db.ts';
import { NS_KEYS, type ScoreComponent } from './calc.ts';

export const WORKSPACE_OREK_PATH = path.resolve(
  path.dirname(new URL(import.meta.url).pathname),
  '../../Orek2an nilai-S1-2627.xlsx',
);

export function normalizeClassName(sheetName: string): string {
  return sheetName
    .trim()
    .replace(/\s*\((\d+)\)/, '-$1')
    .replace(/\s+/g, '');
}

export function normalizeStudentName(name: string): string {
  return name.trim().replace(/\s+/g, ' ').toUpperCase();
}

function toNumOrNull(val: unknown): number | null {
  if (val === null || val === undefined || val === '') return null;
  const n = Number(val);
  return Number.isFinite(n) ? n : null;
}

export interface WorkspaceImportResult {
  classesImported: number;
  studentsImported: number;
  scoresImported: number;
}

export function importFromOrek2an(
  db: DatabaseSync,
  filePath = WORKSPACE_OREK_PATH,
): WorkspaceImportResult {
  if (!fs.existsSync(filePath)) {
    throw new Error(`File tidak ditemukan: ${filePath}`);
  }
  const buf = fs.readFileSync(filePath);
  if (buf.length === 0) {
    throw new Error(`File kosong (0 byte): ${filePath}`);
  }

  const wb = XLSX.read(buf, { type: 'buffer' });
  let classesImported = 0;
  let studentsImported = 0;
  let scoresImported = 0;

  db.exec('BEGIN;');
  try {
    const upsertClass = db.prepare(`
      INSERT INTO classes (name, original_sheet_name, grade_level, ns_config_json, weight_rerata, weight_sas)
      VALUES (?, ?, ?, ?, ?, ?)
      ON CONFLICT(name) DO UPDATE SET
        original_sheet_name = excluded.original_sheet_name,
        ns_config_json = excluded.ns_config_json,
        weight_rerata = excluded.weight_rerata,
        weight_sas = excluded.weight_sas
      RETURNING id
    `);

    const getStudentsByClass = db.prepare(
      'SELECT id, name FROM students WHERE class_id = ?',
    );
    const insertStudent = db.prepare(
      'INSERT INTO students (class_id, no_urut, name) VALUES (?, ?, ?) RETURNING id',
    );
    const updateStudentNo = db.prepare(
      'UPDATE students SET no_urut = ?, name = ? WHERE id = ?',
    );
    const upsertScore = db.prepare(`
      INSERT INTO scores (student_id, component, raw_score, source, status)
      VALUES (?, ?, ?, 'import_orek2an', '')
      ON CONFLICT(student_id, component) DO UPDATE SET
        raw_score = excluded.raw_score,
        source = 'import_orek2an',
        updated_at = CURRENT_TIMESTAMP
    `);

    for (const sheetName of wb.SheetNames) {
      if (sheetName.toLowerCase().includes('baca')) continue;
      const ws = wb.Sheets[sheetName];
      const normName = normalizeClassName(sheetName);
      const gradeLevel = normName.startsWith('XI') ? 'XI' : 'X';

      const cellVal = (addr: string) => ws[addr]?.v;
      const wRerata = toNumOrNull(cellVal('Y7')) ?? 3;
      const wSas = toNumOrNull(cellVal('Z7')) ?? 1;

      const nsCols = ['C', 'D', 'E', 'F', 'G', 'H', 'I', 'J', 'K', 'L'];
      const nsConfig = DEFAULT_NS_CONFIG.map((item, idx) => {
        const w = toNumOrNull(cellVal(`${nsCols[idx]}7`));
        const hasWeight = w !== null && w > 0;
        return {
          ...item,
          weight: hasWeight ? w : 0,
          active: hasWeight,
        };
      });

      const classRow = upsertClass.get(
        normName,
        sheetName,
        gradeLevel,
        JSON.stringify(nsConfig),
        wRerata,
        wSas,
      ) as { id: number };
      const classId = classRow.id;
      classesImported++;

      const existing = new Map<string, number>();
      for (const s of getStudentsByClass.all(classId) as Array<{ id: number; name: string }>) {
        existing.set(normalizeStudentName(s.name), s.id);
      }

      for (let r = 9; r <= 55; r++) {
        const rawName = cellVal(`B${r}`);
        if (!rawName || String(rawName).trim() === '') continue;
        const cleanName = String(rawName).trim();
        const noUrut = toNumOrNull(cellVal(`A${r}`)) ?? r - 8;
        const normStudent = normalizeStudentName(cleanName);

        let studentId = existing.get(normStudent);
        if (!studentId) {
          const inserted = insertStudent.get(classId, noUrut, cleanName) as { id: number };
          studentId = inserted.id;
          existing.set(normStudent, studentId);
        } else {
          updateStudentNo.run(noUrut, cleanName, studentId);
        }
        studentsImported++;

        const clearImportedScore = db.prepare(
          "DELETE FROM scores WHERE student_id = ? AND component = ? AND source = 'import_orek2an'",
        );
        for (let idx = 0; idx < NS_KEYS.length; idx++) {
          const val = toNumOrNull(cellVal(`${nsCols[idx]}${r}`));
          if (val !== null) {
            upsertScore.run(studentId, NS_KEYS[idx], val);
            scoresImported++;
          } else {
            clearImportedScore.run(studentId, NS_KEYS[idx]);
          }
        }
        const sasVal = toNumOrNull(cellVal(`Z${r}`));
        if (sasVal !== null) {
          upsertScore.run(studentId, 'sas_akhir', sasVal);
          scoresImported++;
        } else {
          clearImportedScore.run(studentId, 'sas_akhir');
        }
      }
    }

    db.exec('COMMIT;');
  } catch (err) {
    db.exec('ROLLBACK;');
    throw err;
  }

  return { classesImported, studentsImported, scoresImported };
}

export interface ExportUploadPreviewRow {
  name: string;
  score: number | null;
  status: string;
  matchedStudentId: number | null;
  matchedStudentName: string | null;
  action: 'update' | 'create' | 'skip';
}

export function parseAndApplyExportUpload(
  db: DatabaseSync,
  buffer: Buffer,
  classId: number,
  targetComponent: ScoreComponent,
  dryRun: boolean,
): {
  preview: ExportUploadPreviewRow[];
  updatedCount: number;
  createdCount: number;
} {
  if (!buffer || buffer.length === 0) {
    throw new Error('File Excel kosong (0 byte) atau rusak, tidak bisa dibaca.');
  }

  let wb: XLSX.WorkBook;
  try {
    wb = XLSX.read(buffer, { type: 'buffer' });
  } catch {
    throw new Error('Format file tidak valid. Pastikan file berupa .xlsx yang tidak rusak.');
  }

  const sheetName = wb.SheetNames[0];
  if (!sheetName) {
    throw new Error('Workbook tidak memiliki sheet.');
  }
  const ws = wb.Sheets[sheetName];
  const rows = XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1, defval: null });

  const existingStudents = db
    .prepare('SELECT id, name, no_urut FROM students WHERE class_id = ?')
    .all(classId) as Array<{ id: number; name: string; no_urut: number }>;

  const studentMap = new Map<string, { id: number; name: string }>();
  let maxNo = 0;
  for (const s of existingStudents) {
    studentMap.set(normalizeStudentName(s.name), { id: s.id, name: s.name });
    if (s.no_urut > maxNo) maxNo = s.no_urut;
  }

  const preview: ExportUploadPreviewRow[] = [];
  // Data starts at row 6 (0-indexed 5), header at row 5 (0-indexed 4)
  for (let i = 5; i < rows.length; i++) {
    const row = rows[i];
    if (!row || !row[0]) continue;
    const rawName = String(row[0]).trim();
    if (!rawName) continue;

    const score = toNumOrNull(row[5]); // Column F (Score)
    const status = row[7] ? String(row[7]).trim() : '';
    const match = studentMap.get(normalizeStudentName(rawName));

    preview.push({
      name: rawName,
      score,
      status,
      matchedStudentId: match?.id ?? null,
      matchedStudentName: match?.name ?? null,
      action: score === null ? 'skip' : match ? 'update' : 'create',
    });
  }

  if (dryRun) {
    return {
      preview,
      updatedCount: preview.filter((p) => p.action === 'update').length,
      createdCount: preview.filter((p) => p.action === 'create').length,
    };
  }

  let updatedCount = 0;
  let createdCount = 0;

  db.exec('BEGIN;');
  try {
    const insertStudent = db.prepare(
      'INSERT INTO students (class_id, no_urut, name) VALUES (?, ?, ?) RETURNING id',
    );
    const upsertScore = db.prepare(`
      INSERT INTO scores (student_id, component, raw_score, source, status)
      VALUES (?, ?, ?, 'import_export', ?)
      ON CONFLICT(student_id, component) DO UPDATE SET
        raw_score = excluded.raw_score,
        source = 'import_export',
        status = excluded.status,
        updated_at = CURRENT_TIMESTAMP
    `);

    for (const item of preview) {
      if (item.action === 'skip' || item.score === null) continue;
      let studentId = item.matchedStudentId;
      if (!studentId) {
        maxNo++;
        const res = insertStudent.get(classId, maxNo, item.name) as { id: number };
        studentId = res.id;
        createdCount++;
      } else {
        updatedCount++;
      }
      upsertScore.run(studentId, targetComponent, item.score, item.status);
    }
    db.exec('COMMIT;');
  } catch (err) {
    db.exec('ROLLBACK;');
    throw err;
  }

  return { preview, updatedCount, createdCount };
}
