import express from 'express';
import cors from 'cors';
import multer from 'multer';
import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { getDb, DEFAULT_NS_CONFIG } from './db.ts';
import {
  computeClassSheet,
  calcAvg,
  calcMedian,
  calcStdDev,
  type ClassRecord,
  type StudentRecord,
  type ScoreRecord,
  type AdjustmentRule,
  type ScoreComponent,
  type AdjustmentTarget,
  type AnomalyItem,
} from './calc.ts';
import {
  importFromOrek2an,
  parseAndApplyExportUpload,
  WORKSPACE_OREK_PATH,
} from './importer.ts';
import {
  DEFAULT_REKAP_CRITERIA,
  getSavedRekapCriteria,
  previewRekapNoteConversion,
  applyRekapNoteConversion,
  type RekapNoteCriteria,
} from './rekapNote.ts';
import { EXPORTERS, type ExportMode } from './exporters/index.ts';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DIST_DIR = path.resolve(__dirname, '../dist');
const PORT = Number(process.env.PORT ?? 3001);

const app = express();
app.use(cors());
app.use(express.json({ limit: '5mb' }));

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 10 * 1024 * 1024 } });

const db = getDb();

// Auto-import workspace file on first startup if DB is empty
const classCountRow = db.prepare('SELECT COUNT(*) as cnt FROM classes').get() as { cnt: number };
if (classCountRow.cnt === 0 && fs.existsSync(WORKSPACE_OREK_PATH)) {
  try {
    const res = importFromOrek2an(db, WORKSPACE_OREK_PATH);
    console.log(
      `[init] Auto-imported ${res.classesImported} kelas, ${res.studentsImported} siswa, ${res.scoresImported} nilai dari Orek2an.`,
    );
  } catch (err) {
    console.error('[init] Auto-import gagal:', err);
  }
}

function getAllClasses(): ClassRecord[] {
  return db
    .prepare(
      `SELECT * FROM classes ORDER BY CASE WHEN grade_level = 'X' THEN 1 ELSE 2 END, CAST(REPLACE(REPLACE(name, 'XI-', ''), 'X-', '') AS INTEGER), name`,
    )
    .all() as unknown as ClassRecord[];
}

function getAllRules(): AdjustmentRule[] {
  return db.prepare('SELECT * FROM adjustment_rules').all() as unknown as AdjustmentRule[];
}

function getClassData(classId: number) {
  const cls = db.prepare('SELECT * FROM classes WHERE id = ?').get(classId) as unknown as
    | ClassRecord
    | undefined;
  if (!cls) return null;
  const students = db
    .prepare('SELECT * FROM students WHERE class_id = ? ORDER BY no_urut, id')
    .all(classId) as unknown as StudentRecord[];
  const scores = db
    .prepare(
      'SELECT sc.* FROM scores sc JOIN students st ON st.id = sc.student_id WHERE st.class_id = ?',
    )
    .all(classId) as unknown as ScoreRecord[];
  return { cls, students, scores };
}

// 1. Dashboard summary (student-weighted + grade comparison + top/bottom + critical anomalies)
app.get('/api/dashboard', (req, res) => {
  const gapThreshold = Number(req.query.gapThreshold ?? 30);
  const classes = getAllClasses();
  const rules = getAllRules();

  const classStats = [];
  const allAnomalies: AnomalyItem[] = [];
  let totalStudents = 0;
  let totalBelowKkmRaw = 0;
  let totalBelowKkmAdj = 0;
  let totalEmptyCells = 0;

  const allFinalsRaw: number[] = [];
  const allFinalsAdj: number[] = [];
  const compAcc: Record<string, number[]> = {
    ns1: [],
    ns2: [],
    ns3: [],
    pts: [],
    rerata: [],
    sas_akhir: [],
  };

  const gradeBuckets: Record<
    string,
    { studentCount: number; raw: number[]; adj: number[]; belowRaw: number; belowAdj: number }
  > = {
    X: { studentCount: 0, raw: [], adj: [], belowRaw: 0, belowAdj: 0 },
    XI: { studentCount: 0, raw: [], adj: [], belowRaw: 0, belowAdj: 0 },
  };

  const studentHighlights: Array<{
    classId: number;
    className: string;
    studentId: number;
    studentName: string;
    finalRaw: number | null;
    finalAdj: number | null;
  }> = [];

  const distRaw = { lt60: 0, b60_74: 0, b75_84: 0, b85_100: 0 };
  const distAdj = { lt60: 0, b60_74: 0, b75_84: 0, b85_100: 0 };

  for (const cls of classes) {
    const data = getClassData(cls.id);
    if (!data) continue;
    const computed = computeClassSheet(cls, data.students, data.scores, rules, gapThreshold);
    classStats.push(computed.stats);
    allAnomalies.push(...computed.anomalies);

    totalStudents += computed.stats.studentCount;
    totalBelowKkmRaw += computed.stats.belowKkmRaw;
    totalBelowKkmAdj += computed.stats.belowKkmAdj;

    totalEmptyCells +=
      (computed.stats.studentCount - computed.stats.filledCounts.ns1) +
      (computed.stats.studentCount - computed.stats.filledCounts.sas_akhir);

    distRaw.lt60 += computed.stats.distributionRaw.lt60;
    distRaw.b60_74 += computed.stats.distributionRaw.b60_74;
    distRaw.b75_84 += computed.stats.distributionRaw.b75_84;
    distRaw.b85_100 += computed.stats.distributionRaw.b85_100;

    distAdj.lt60 += computed.stats.distributionAdj.lt60;
    distAdj.b60_74 += computed.stats.distributionAdj.b60_74;
    distAdj.b75_84 += computed.stats.distributionAdj.b75_84;
    distAdj.b85_100 += computed.stats.distributionAdj.b85_100;

    const gb = gradeBuckets[cls.grade_level] ?? gradeBuckets.X;
    gb.studentCount += computed.stats.studentCount;
    gb.belowRaw += computed.stats.belowKkmRaw;
    gb.belowAdj += computed.stats.belowKkmAdj;

    for (const r of computed.rows) {
      if (r.finalRaw !== null) {
        allFinalsRaw.push(r.finalRaw);
        gb.raw.push(r.finalRaw);
      }
      if (r.finalAdj !== null) {
        allFinalsAdj.push(r.finalAdj);
        gb.adj.push(r.finalAdj);
        studentHighlights.push({
          classId: cls.id,
          className: cls.name,
          studentId: r.studentId,
          studentName: r.name,
          finalRaw: r.finalRaw,
          finalAdj: r.finalAdj,
        });
      }
      if (r.cells.ns1.raw !== null) compAcc.ns1.push(r.cells.ns1.raw);
      if (r.cells.ns2.raw !== null) compAcc.ns2.push(r.cells.ns2.raw);
      if (r.cells.ns3.raw !== null) compAcc.ns3.push(r.cells.ns3.raw);
      if (r.ptsRaw !== null) compAcc.pts.push(r.ptsRaw);
      if (r.rerataRaw !== null) compAcc.rerata.push(r.rerataRaw);
      if (r.cells.sas_akhir.raw !== null) compAcc.sas_akhir.push(r.cells.sas_akhir.raw);
    }
  }

  const anomalyByType: Record<string, number> = {};
  for (const a of allAnomalies) {
    anomalyByType[a.type] = (anomalyByType[a.type] ?? 0) + 1;
  }

  const sortedByAdj = [...studentHighlights].sort(
    (a, b) => (b.finalAdj ?? -1) - (a.finalAdj ?? -1),
  );
  const topStudents = sortedByAdj.slice(0, 5);
  const bottomStudents = [...sortedByAdj].reverse().slice(0, 5);

  const criticalAnomalies = allAnomalies
    .filter((a) => a.severity === 'high')
    .slice(0, 15);

  const gradeComparison = (['X', 'XI'] as const).map((lvl) => {
    const g = gradeBuckets[lvl];
    return {
      gradeLevel: lvl,
      studentCount: g.studentCount,
      avgRaw: calcAvg(g.raw),
      avgAdj: calcAvg(g.adj),
      belowKkmRaw: g.belowRaw,
      belowKkmAdj: g.belowAdj,
      passRateRaw:
        g.raw.length > 0
          ? Math.round(((g.raw.length - g.belowRaw) / g.raw.length) * 1000) / 10
          : null,
      passRateAdj:
        g.adj.length > 0
          ? Math.round(((g.adj.length - g.belowAdj) / g.adj.length) * 1000) / 10
          : null,
    };
  });

  res.json({
    kpi: {
      totalClasses: classes.length,
      totalStudents,
      avgFinalRaw: calcAvg(allFinalsRaw),
      avgFinalAdj: calcAvg(allFinalsAdj),
      medianRaw: calcMedian(allFinalsRaw),
      medianAdj: calcMedian(allFinalsAdj),
      stdDevRaw: calcStdDev(allFinalsRaw),
      stdDevAdj: calcStdDev(allFinalsAdj),
      passRateRaw:
        allFinalsRaw.length > 0
          ? Math.round(((allFinalsRaw.length - totalBelowKkmRaw) / allFinalsRaw.length) * 1000) / 10
          : null,
      passRateAdj:
        allFinalsAdj.length > 0
          ? Math.round(((allFinalsAdj.length - totalBelowKkmAdj) / allFinalsAdj.length) * 1000) / 10
          : null,
      belowKkmRaw: totalBelowKkmRaw,
      belowKkmAdj: totalBelowKkmAdj,
      totalEmptyNs1Ns3: totalEmptyCells,
      totalAnomalies: allAnomalies.length,
    },
    componentAverages: {
      ns1: calcAvg(compAcc.ns1),
      ns2: calcAvg(compAcc.ns2),
      ns3: calcAvg(compAcc.ns3),
      pts: calcAvg(compAcc.pts),
      rerata: calcAvg(compAcc.rerata),
      sas_akhir: calcAvg(compAcc.sas_akhir),
    },
    gradeComparison,
    topStudents,
    bottomStudents,
    criticalAnomalies,
    distributionRaw: distRaw,
    distributionAdj: distAdj,
    anomalyByType,
    classes: classStats,
  });
});

// 2. Anomalies list
app.get('/api/anomalies', (req, res) => {
  const classIdFilter = req.query.classId ? Number(req.query.classId) : null;
  const typeFilter = req.query.type ? String(req.query.type) : null;
  const gapThreshold = Number(req.query.gapThreshold ?? 30);

  const classes = getAllClasses();
  const rules = getAllRules();
  const items = [];
  const countsByType: Record<string, number> = {};

  for (const cls of classes) {
    if (classIdFilter && cls.id !== classIdFilter) continue;
    const data = getClassData(cls.id);
    if (!data) continue;
    const computed = computeClassSheet(cls, data.students, data.scores, rules, gapThreshold);
    for (const a of computed.anomalies) {
      countsByType[a.type] = (countsByType[a.type] ?? 0) + 1;
      if (!typeFilter || a.type === typeFilter) {
        items.push(a);
      }
    }
  }

  const sevRank = { high: 0, medium: 1, low: 2 };
  items.sort((a, b) => sevRank[a.severity] - sevRank[b.severity]);

  res.json({ items, countsByType, total: items.length });
});

// 3. Classes CRUD
app.get('/api/classes', (_req, res) => {
  res.json(getAllClasses());
});

app.post('/api/classes', (req, res) => {
  const { name, subject = 'KKA', kkm = 75 } = req.body ?? {};
  if (!name || typeof name !== 'string') {
    res.status(400).json({ error: 'Nama kelas wajib diisi' });
    return;
  }
  const cleanName = name.trim();
  const gradeLevel = cleanName.toUpperCase().startsWith('XI') ? 'XI' : 'X';
  try {
    const row = db
      .prepare(
        'INSERT INTO classes (name, grade_level, subject, kkm, ns_config_json) VALUES (?, ?, ?, ?, ?) RETURNING *',
      )
      .get(cleanName, gradeLevel, subject, Number(kkm), JSON.stringify(DEFAULT_NS_CONFIG));
    res.status(201).json(row);
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

app.patch('/api/classes/:id', (req, res) => {
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM classes WHERE id = ?').get(id) as unknown as
    | ClassRecord
    | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Kelas tidak ditemukan' });
    return;
  }

  const {
    subject = existing.subject,
    kkm = existing.kkm,
    weight_rerata = existing.weight_rerata,
    weight_sas = existing.weight_sas,
    use_ns3_as_sas = existing.use_ns3_as_sas,
    denom_mode = existing.denom_mode,
    sas_mode = existing.sas_mode ?? 'excel_exact',
    nsConfig,
    applyToAllClasses = false,
  } = req.body ?? {};

  const nsJson = nsConfig ? JSON.stringify(nsConfig) : existing.ns_config_json;
  const cleanDenom = denom_mode === 'fixed' ? 'fixed' : 'filled';
  const cleanSasMode = sas_mode === 'fallback_ns3' ? 'fallback_ns3' : 'excel_exact';

  if (applyToAllClasses) {
    db.prepare(
      `UPDATE classes SET
        subject = ?,
        kkm = ?,
        weight_rerata = ?,
        weight_sas = ?,
        use_ns3_as_sas = ?,
        denom_mode = ?,
        sas_mode = ?,
        ns_config_json = ?`,
    ).run(
      String(subject),
      Number(kkm),
      Number(weight_rerata),
      Number(weight_sas),
      use_ns3_as_sas ? 1 : 0,
      cleanDenom,
      cleanSasMode,
      nsJson,
    );
    const updated = db.prepare('SELECT * FROM classes WHERE id = ?').get(id);
    res.json(updated);
    return;
  }

  const updated = db
    .prepare(
      `UPDATE classes SET
        subject = ?,
        kkm = ?,
        weight_rerata = ?,
        weight_sas = ?,
        use_ns3_as_sas = ?,
        denom_mode = ?,
        sas_mode = ?,
        ns_config_json = ?
      WHERE id = ? RETURNING *`,
    )
    .get(
      String(subject),
      Number(kkm),
      Number(weight_rerata),
      Number(weight_sas),
      use_ns3_as_sas ? 1 : 0,
      cleanDenom,
      cleanSasMode,
      nsJson,
      id,
    );

  res.json(updated);
});

// 4. Class Sheet & Live Katrol Sheet Preview
app.get('/api/classes/:id/sheet', (req, res) => {
  const id = Number(req.params.id);
  const gapThreshold = Number(req.query.gapThreshold ?? 30);
  const data = getClassData(id);
  if (!data) {
    res.status(404).json({ error: 'Kelas tidak ditemukan' });
    return;
  }
  const rules = getAllRules();
  const computed = computeClassSheet(data.cls, data.students, data.scores, rules, gapThreshold);
  res.json({
    classInfo: data.cls,
    ...computed,
  });
});

app.post('/api/classes/:id/sheet-preview', (req, res) => {
  const id = Number(req.params.id);
  const gapThreshold = Number(req.body?.gapThreshold ?? 30);
  const data = getClassData(id);
  if (!data) {
    res.status(404).json({ error: 'Kelas tidak ditemukan' });
    return;
  }

  const rawRule = req.body?.candidateRule;
  let simulatedRules = getAllRules();

  if (rawRule && typeof rawRule === 'object') {
    const candidateRule: AdjustmentRule = {
      scope: String(rawRule.scope ?? 'global'),
      target_component: (rawRule.target_component ?? 'final_score') as AdjustmentTarget,
      mode: rawRule.mode ?? 'none',
      min_target: Number(rawRule.min_target ?? 75),
      mid_target: Number(rawRule.mid_target ?? 82),
      max_target: Number(rawRule.max_target ?? 95),
      boost_points: Number(rawRule.boost_points ?? 10),
      source_min:
        rawRule.source_min !== null && rawRule.source_min !== '' && rawRule.source_min !== undefined
          ? Number(rawRule.source_min)
          : null,
      source_max:
        rawRule.source_max !== null && rawRule.source_max !== '' && rawRule.source_max !== undefined
          ? Number(rawRule.source_max)
          : null,
      apply_to_empty: rawRule.apply_to_empty ? 1 : 0,
      never_decrease: rawRule.never_decrease !== undefined ? (rawRule.never_decrease ? 1 : 0) : 1,
      exclude_zero: rawRule.exclude_zero !== undefined ? (rawRule.exclude_zero ? 1 : 0) : 1,
      active: rawRule.mode === 'none' ? 0 : 1,
    };

    simulatedRules = [
      ...simulatedRules.filter(
        (r) =>
          !(
            r.scope === candidateRule.scope &&
            r.target_component === candidateRule.target_component
          ),
      ),
      candidateRule,
    ];
  }

  const computed = computeClassSheet(
    data.cls,
    data.students,
    data.scores,
    simulatedRules,
    gapThreshold,
  );
  res.json({
    classInfo: data.cls,
    ...computed,
  });
});

// 5. Bulk Operations (per class or all classes)
function runBulkForClass(
  classId: number,
  body: {
    action: 'fill_component' | 'copy_component' | 'add_bonus' | 'clear_overrides';
    component?: ScoreComponent;
    fromComponent?: ScoreComponent;
    toComponent?: ScoreComponent;
    value?: number;
    delta?: number;
    onlyEmpty?: boolean;
  },
): number {
  const students = db
    .prepare('SELECT id FROM students WHERE class_id = ?')
    .all(classId) as Array<{ id: number }>;
  let affected = 0;

  if (body.action === 'clear_overrides') {
    const stmt = db.prepare(
      'UPDATE scores SET manual_override = NULL WHERE student_id = ? AND manual_override IS NOT NULL',
    );
    for (const st of students) {
      const info = stmt.run(st.id);
      affected += Number(info.changes);
    }
    return affected;
  }

  if (body.action === 'fill_component' && body.component && body.value !== undefined) {
    const val = Number(body.value);
    if (!Number.isFinite(val)) throw new Error('Nilai tidak valid');
    const getScore = db.prepare(
      'SELECT raw_score FROM scores WHERE student_id = ? AND component = ?',
    );
    const upsert = db.prepare(`
      INSERT INTO scores (student_id, component, raw_score, source)
      VALUES (?, ?, ?, 'bulk')
      ON CONFLICT(student_id, component) DO UPDATE SET
        raw_score = excluded.raw_score,
        source = 'bulk',
        updated_at = CURRENT_TIMESTAMP
    `);
    for (const st of students) {
      const existing = getScore.get(st.id, body.component) as { raw_score: number | null } | undefined;
      if (body.onlyEmpty && existing && existing.raw_score !== null) continue;
      upsert.run(st.id, body.component, val);
      affected++;
    }
    return affected;
  }

  if (body.action === 'copy_component' && body.fromComponent && body.toComponent) {
    const getScore = db.prepare(
      'SELECT raw_score FROM scores WHERE student_id = ? AND component = ?',
    );
    const upsert = db.prepare(`
      INSERT INTO scores (student_id, component, raw_score, source)
      VALUES (?, ?, ?, 'bulk_copy')
      ON CONFLICT(student_id, component) DO UPDATE SET
        raw_score = excluded.raw_score,
        source = 'bulk_copy',
        updated_at = CURRENT_TIMESTAMP
    `);
    for (const st of students) {
      const src = getScore.get(st.id, body.fromComponent) as { raw_score: number | null } | undefined;
      if (!src || src.raw_score === null) continue;
      const dst = getScore.get(st.id, body.toComponent) as { raw_score: number | null } | undefined;
      if (body.onlyEmpty && dst && dst.raw_score !== null) continue;
      upsert.run(st.id, body.toComponent, src.raw_score);
      affected++;
    }
    return affected;
  }

  if (body.action === 'add_bonus' && body.component && body.delta !== undefined) {
    const delta = Number(body.delta);
    if (!Number.isFinite(delta)) throw new Error('Nilai bonus tidak valid');
    const getScore = db.prepare(
      'SELECT raw_score FROM scores WHERE student_id = ? AND component = ?',
    );
    const update = db.prepare(
      'UPDATE scores SET raw_score = ?, updated_at = CURRENT_TIMESTAMP WHERE student_id = ? AND component = ?',
    );
    for (const st of students) {
      const existing = getScore.get(st.id, body.component) as { raw_score: number | null } | undefined;
      if (!existing || existing.raw_score === null) continue;
      const nextVal = Math.max(0, Math.min(100, existing.raw_score + delta));
      update.run(nextVal, st.id, body.component);
      affected++;
    }
    return affected;
  }

  throw new Error('Aksi massal tidak dikenali');
}

app.post('/api/classes/:id/bulk', (req, res) => {
  const classId = Number(req.params.id);
  db.exec('BEGIN;');
  try {
    const affected = runBulkForClass(classId, req.body);
    db.exec('COMMIT;');
    res.json({ ok: true, affected });
  } catch (err) {
    db.exec('ROLLBACK;');
    res.status(400).json({ error: (err as Error).message });
  }
});

app.post('/api/bulk', (req, res) => {
  const classes = getAllClasses();
  db.exec('BEGIN;');
  try {
    let affected = 0;
    for (const c of classes) {
      affected += runBulkForClass(c.id, req.body);
    }
    db.exec('COMMIT;');
    res.json({ ok: true, affected });
  } catch (err) {
    db.exec('ROLLBACK;');
    res.status(400).json({ error: (err as Error).message });
  }
});

// 6. Scores & Student Notes update
app.patch('/api/scores', (req, res) => {
  const { updates } = req.body as {
    updates: Array<{
      studentId: number;
      component?: ScoreComponent;
      rawScore?: number | null;
      manualOverride?: number | null;
      notes?: string;
    }>;
  };

  if (!Array.isArray(updates) || updates.length === 0) {
    res.status(400).json({ error: 'updates wajib berupa array' });
    return;
  }

  // Validasi anti-salah: komponen dikenal & nilai 0..100 atau kosong
  const allowedComponents = new Set<string>([
    'ns1', 'ns2', 'ns3', 'ns4', 'ns5', 'ns6', 'ns7', 'ns8', 'ns9', 'ns10', 'sas_akhir', 'final_score',
  ]);
  const isValidScore = (v: unknown) =>
    v === null || (typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 100);
  for (const u of updates) {
    if (!Number.isInteger(Number(u.studentId))) {
      res.status(400).json({ error: 'studentId tidak valid' });
      return;
    }
    if (u.component !== undefined) {
      if (!allowedComponents.has(String(u.component))) {
        res.status(400).json({ error: `Komponen tidak dikenal: ${u.component}` });
        return;
      }
      if (String(u.component) === 'final_score' && u.rawScore !== undefined) {
        res.status(400).json({ error: 'Nilai Akhir hanya bisa diisi lewat override manual' });
        return;
      }
      if (u.rawScore !== undefined && !isValidScore(u.rawScore)) {
        res.status(400).json({ error: 'Nilai harus angka 0 – 100 atau kosong' });
        return;
      }
      if (u.manualOverride !== undefined && !isValidScore(u.manualOverride)) {
        res.status(400).json({ error: 'Nilai override harus angka 0 – 100 atau kosong' });
        return;
      }
    }
  }

  db.exec('BEGIN;');
  try {
    const upsertRaw = db.prepare(`
      INSERT INTO scores (student_id, component, raw_score, source)
      VALUES (?, ?, ?, 'manual')
      ON CONFLICT(student_id, component) DO UPDATE SET
        raw_score = excluded.raw_score,
        source = 'manual',
        updated_at = CURRENT_TIMESTAMP
    `);
    const upsertOverride = db.prepare(`
      INSERT INTO scores (student_id, component, manual_override, source)
      VALUES (?, ?, ?, 'manual')
      ON CONFLICT(student_id, component) DO UPDATE SET
        manual_override = excluded.manual_override,
        updated_at = CURRENT_TIMESTAMP
    `);
    const updateNotes = db.prepare('UPDATE students SET notes = ? WHERE id = ?');

    for (const u of updates) {
      if (u.notes !== undefined) {
        updateNotes.run(String(u.notes), u.studentId);
      }
      if (u.component) {
        if (u.rawScore !== undefined) {
          upsertRaw.run(u.studentId, u.component, u.rawScore);
        }
        if (u.manualOverride !== undefined) {
          upsertOverride.run(u.studentId, u.component, u.manualOverride);
        }
      }
    }
    db.exec('COMMIT;');
    res.json({ ok: true, count: updates.length });
  } catch (err) {
    db.exec('ROLLBACK;');
    res.status(500).json({ error: (err as Error).message });
  }
});

// 7. Students add/delete
app.post('/api/classes/:id/students', (req, res) => {
  const classId = Number(req.params.id);
  const { name, notes = '' } = req.body ?? {};
  if (!name || typeof name !== 'string') {
    res.status(400).json({ error: 'Nama siswa wajib diisi' });
    return;
  }
  const maxRow = db
    .prepare('SELECT COALESCE(MAX(no_urut), 0) as m FROM students WHERE class_id = ?')
    .get(classId) as { m: number };
  const row = db
    .prepare('INSERT INTO students (class_id, no_urut, name, notes) VALUES (?, ?, ?, ?) RETURNING *')
    .get(classId, maxRow.m + 1, name.trim(), String(notes));
  res.status(201).json(row);
});

app.delete('/api/students/:id', (req, res) => {
  const id = Number(req.params.id);
  db.prepare('DELETE FROM students WHERE id = ?').run(id);
  res.json({ ok: true });
});

// 8. Adjustments CRUD + Preview
app.get('/api/adjustments', (_req, res) => {
  res.json(getAllRules());
});

app.put('/api/adjustments', (req, res) => {
  const {
    scope = 'global',
    target_component = 'final_score',
    mode = 'none',
    min_target = 75,
    mid_target = 82,
    max_target = 95,
    boost_points = 10,
    source_min = null,
    source_max = null,
    apply_to_empty = 0,
    never_decrease = 1,
    exclude_zero = 1,
    active = 1,
  } = req.body ?? {};

  const row = db
    .prepare(
      `INSERT INTO adjustment_rules (
         scope, target_component, mode, min_target, mid_target, max_target, boost_points,
         source_min, source_max, apply_to_empty, never_decrease, exclude_zero, active
       )
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(scope, target_component) DO UPDATE SET
         mode = excluded.mode,
         min_target = excluded.min_target,
         mid_target = excluded.mid_target,
         max_target = excluded.max_target,
         boost_points = excluded.boost_points,
         source_min = excluded.source_min,
         source_max = excluded.source_max,
         apply_to_empty = excluded.apply_to_empty,
         never_decrease = excluded.never_decrease,
         exclude_zero = excluded.exclude_zero,
         active = excluded.active
       RETURNING *`,
    )
    .get(
      String(scope),
      String(target_component),
      String(mode),
      Number(min_target),
      Number(mid_target),
      Number(max_target),
      Number(boost_points),
      source_min !== null && source_min !== '' && source_min !== undefined ? Number(source_min) : null,
      source_max !== null && source_max !== '' && source_max !== undefined ? Number(source_max) : null,
      apply_to_empty ? 1 : 0,
      never_decrease ? 1 : 0,
      exclude_zero ? 1 : 0,
      active ? 1 : 0,
    );

  res.json(row);
});

app.delete('/api/adjustments', (_req, res) => {
  db.prepare('DELETE FROM adjustment_rules').run();
  res.json({ ok: true });
});

app.delete('/api/adjustments/:id', (req, res) => {
  db.prepare('DELETE FROM adjustment_rules WHERE id = ?').run(Number(req.params.id));
  res.json({ ok: true });
});

app.post('/api/adjustments/preview', (req, res) => {
  const candidateRule: AdjustmentRule = {
    scope: String(req.body.scope ?? 'global'),
    target_component: (req.body.target_component ?? 'final_score') as AdjustmentTarget,
    mode: req.body.mode ?? 'none',
    min_target: Number(req.body.min_target ?? 75),
    mid_target: Number(req.body.mid_target ?? 82),
    max_target: Number(req.body.max_target ?? 95),
    boost_points: Number(req.body.boost_points ?? 10),
    source_min:
      req.body.source_min !== null && req.body.source_min !== '' && req.body.source_min !== undefined
        ? Number(req.body.source_min)
        : null,
    source_max:
      req.body.source_max !== null && req.body.source_max !== '' && req.body.source_max !== undefined
        ? Number(req.body.source_max)
        : null,
    apply_to_empty: req.body.apply_to_empty ? 1 : 0,
    never_decrease: req.body.never_decrease !== undefined ? (req.body.never_decrease ? 1 : 0) : 1,
    exclude_zero: req.body.exclude_zero !== undefined ? (req.body.exclude_zero ? 1 : 0) : 1,
    active: req.body.mode === 'none' ? 0 : 1,
  };

  const classes = getAllClasses();
  const targetClasses =
    candidateRule.scope === 'global'
      ? classes
      : classes.filter((c) => String(c.id) === candidateRule.scope);

  const existingRules = getAllRules().filter(
    (r) =>
      !(r.scope === candidateRule.scope && r.target_component === candidateRule.target_component),
  );
  const simulatedRules = [...existingRules, candidateRule];

  const previewRows: Array<{
    className: string;
    studentName: string;
    beforeVal: number | null;
    afterVal: number | null;
    finalBefore: number | null;
    finalAfter: number | null;
    delta: number | null;
  }> = [];

  const classSummaries: Array<{
    classId: number;
    className: string;
    studentCount: number;
    avgBefore: number | null;
    avgAfter: number | null;
    minBefore: number | null;
    maxBefore: number | null;
    minAfter: number | null;
    maxAfter: number | null;
    passRateBefore: number | null;
    passRateAfter: number | null;
    changedCount: number;
  }> = [];

  const makeBuckets = (arr: number[]) => ({
    lt60: arr.filter((v) => v < 60).length,
    b60_74: arr.filter((v) => v >= 60 && v < 75).length,
    b75_79: arr.filter((v) => v >= 75 && v < 80).length,
    b80_89: arr.filter((v) => v >= 80 && v < 90).length,
    b90_100: arr.filter((v) => v >= 90).length,
  });

  for (const cls of targetClasses) {
    const data = getClassData(cls.id);
    if (!data) continue;
    const baseSheet = computeClassSheet(cls, data.students, data.scores, []);
    const simSheet = computeClassSheet(cls, data.students, data.scores, simulatedRules);

    const clsBefore: number[] = [];
    const clsAfter: number[] = [];
    let clsChanged = 0;

    for (let i = 0; i < baseSheet.rows.length; i++) {
      const b = baseSheet.rows[i];
      const s = simSheet.rows[i];
      const beforeVal =
        candidateRule.target_component === 'final_score'
          ? b.finalRaw
          : b.cells[candidateRule.target_component as ScoreComponent].raw;
      const afterVal =
        candidateRule.target_component === 'final_score'
          ? s.finalAdj
          : s.cells[candidateRule.target_component as ScoreComponent].adjusted;

      if (beforeVal !== null) clsBefore.push(beforeVal);
      if (afterVal !== null) clsAfter.push(afterVal);
      if (beforeVal !== afterVal && afterVal !== null) clsChanged++;

      const delta =
        beforeVal !== null && afterVal !== null ? Math.round((afterVal - beforeVal) * 10) / 10 : null;
      previewRows.push({
        className: cls.name,
        studentName: b.name,
        beforeVal,
        afterVal,
        finalBefore: b.finalRaw,
        finalAfter: s.finalAdj,
        delta,
      });
    }

    const nonZeroBefore = clsBefore.filter((v) => v > 0);
    const nonZeroAfter = clsAfter.filter((v) => v > 0);

    classSummaries.push({
      classId: cls.id,
      className: cls.name,
      studentCount: baseSheet.rows.length,
      avgBefore: calcAvg(clsBefore),
      avgAfter: calcAvg(clsAfter),
      minBefore: nonZeroBefore.length > 0 ? Math.min(...nonZeroBefore) : (clsBefore[0] ?? null),
      maxBefore: clsBefore.length > 0 ? Math.max(...clsBefore) : null,
      minAfter: nonZeroAfter.length > 0 ? Math.min(...nonZeroAfter) : (clsAfter[0] ?? null),
      maxAfter: clsAfter.length > 0 ? Math.max(...clsAfter) : null,
      passRateBefore:
        clsBefore.length > 0
          ? Math.round((clsBefore.filter((v) => v >= cls.kkm).length / clsBefore.length) * 1000) / 10
          : null,
      passRateAfter:
        clsAfter.length > 0
          ? Math.round((clsAfter.filter((v) => v >= cls.kkm).length / clsAfter.length) * 1000) / 10
          : null,
      changedCount: clsChanged,
    });
  }

  const validBefore = previewRows.map((r) => r.beforeVal).filter((v): v is number => v !== null);
  const validAfter = previewRows.map((r) => r.afterVal).filter((v): v is number => v !== null);
  const changedCount = previewRows.filter(
    (r) => r.beforeVal !== r.afterVal && r.afterVal !== null,
  ).length;
  const decreasedCount = previewRows.filter(
    (r) => r.delta !== null && r.delta < 0,
  ).length;
  const zeroPreservedCount = previewRows.filter(
    (r) => r.beforeVal === 0 && r.afterVal === 0,
  ).length;
  const belowKkmBefore = validBefore.filter((v) => v < 75).length;
  const belowKkmAfter = validAfter.filter((v) => v < 75).length;

  res.json({
    summary: {
      totalStudents: previewRows.length,
      changedCount,
      decreasedCount,
      zeroPreservedCount,
      belowKkmBefore,
      belowKkmAfter,
      passRateBefore:
        validBefore.length > 0
          ? Math.round(((validBefore.length - belowKkmBefore) / validBefore.length) * 1000) / 10
          : null,
      passRateAfter:
        validAfter.length > 0
          ? Math.round(((validAfter.length - belowKkmAfter) / validAfter.length) * 1000) / 10
          : null,
      avgBefore: calcAvg(validBefore),
      avgAfter: calcAvg(validAfter),
      medianBefore: calcMedian(validBefore),
      medianAfter: calcMedian(validAfter),
      minBefore: validBefore.length > 0 ? Math.min(...validBefore) : null,
      maxBefore: validBefore.length > 0 ? Math.max(...validBefore) : null,
      minAfter: validAfter.length > 0 ? Math.min(...validAfter) : null,
      maxAfter: validAfter.length > 0 ? Math.max(...validAfter) : null,
    },
    distributionBefore: makeBuckets(validBefore),
    distributionAfter: makeBuckets(validAfter),
    classSummaries,
    rows: previewRows,
  });
});

// 9. Rekap Note (NS2 Catatan) Criteria, Preview & Apply
app.get('/api/rekap-note/criteria', (_req, res) => {
  res.json(getSavedRekapCriteria(db));
});

app.post('/api/rekap-note/preview', (req, res) => {
  try {
    const criteria: RekapNoteCriteria = {
      ...DEFAULT_REKAP_CRITERIA,
      ...(req.body ?? {}),
    };
    const result = previewRekapNoteConversion(db, criteria);
    res.json(result);
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

app.post('/api/rekap-note/apply', (req, res) => {
  try {
    const criteria: RekapNoteCriteria = {
      ...DEFAULT_REKAP_CRITERIA,
      ...(req.body ?? {}),
    };
    const result = applyRekapNoteConversion(db, criteria);
    res.json(result);
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

// 10. Import & Export
app.post('/api/import/workspace', (_req, res) => {
  try {
    const result = importFromOrek2an(db, WORKSPACE_OREK_PATH);
    res.json({ ok: true, ...result });
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

app.post('/api/import/upload', upload.single('file'), (req, res) => {
  try {
    if (!req.file) {
      res.status(400).json({ error: 'File .xlsx wajib dipilih.' });
      return;
    }
    const classId = Number(req.body.classId);
    const component = (req.body.component ?? 'ns1') as ScoreComponent;
    const dryRun = req.body.dryRun === 'true' || req.body.dryRun === true;

    if (!classId) {
      res.status(400).json({ error: 'Kelas tujuan wajib dipilih.' });
      return;
    }

    const result = parseAndApplyExportUpload(db, req.file.buffer, classId, component, dryRun);
    res.json({ ok: true, ...result });
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

app.get('/api/export/xlsx', (req, res) => {
  const classId = req.query.classId ? Number(req.query.classId) : null;
  const mode = (req.query.mode ?? 'adjusted') as ExportMode;
  const classes = getAllClasses().filter((c) => !classId || c.id === classId);
  const rules = getAllRules();

  const sheets = classes
    .map((cls) => {
      const data = getClassData(cls.id);
      if (!data) return null;
      const computed = computeClassSheet(cls, data.students, data.scores, rules);
      return { cls, nsConfig: computed.nsConfig, rows: computed.rows };
    })
    .filter((s): s is NonNullable<typeof s> => s !== null);

  const buf = EXPORTERS.standard.exportXlsx(sheets, mode);
  const filename =
    classId && sheets[0] ? `Nilai_${sheets[0].cls.name}_${mode}.xlsx` : `Rekap_Nilai_SMAN5_${mode}.xlsx`;
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  res.send(buf);
});

app.get('/api/export/csv', (req, res) => {
  const classId = Number(req.query.classId);
  const mode = (req.query.mode ?? 'adjusted') as ExportMode;
  const data = getClassData(classId);
  if (!data) {
    res.status(404).json({ error: 'Kelas tidak ditemukan' });
    return;
  }
  const rules = getAllRules();
  const computed = computeClassSheet(data.cls, data.students, data.scores, rules);
  const csv = EXPORTERS.standard.exportCsv(
    { cls: data.cls, nsConfig: computed.nsConfig, rows: computed.rows },
    mode,
  );
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="Nilai_${data.cls.name}_${mode}.csv"`);
  res.send(csv);
});

if (fs.existsSync(DIST_DIR)) {
  app.use(express.static(DIST_DIR));
  app.get('/{*splat}', (req, res, next) => {
    if (req.path.startsWith('/api/')) return next();
    res.sendFile(path.join(DIST_DIR, 'index.html'));
  });
}

function getLanIp(): string | null {
  const nets = os.networkInterfaces();
  for (const list of Object.values(nets)) {
    for (const net of list ?? []) {
      if (net.family === 'IPv4' && !net.internal) {
        return net.address;
      }
    }
  }
  return null;
}

app.listen(PORT, '0.0.0.0', () => {
  const lan = getLanIp();
  console.log(`\nGradeTrack SMAN 5 berjalan di:`);
  console.log(`  - Lokal (Mac) : http://localhost:${PORT}`);
  if (lan) {
    console.log(`  - WiFi / HP   : http://${lan}:${PORT}`);
  }
  console.log('');
});
