import type { DatabaseSync } from 'node:sqlite';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import * as XLSX from 'xlsx';
import { normalizeStudentName, WORKSPACE_OREK_PATH } from './importer.ts';

export const WORKSPACE_REKAP_NOTE_PATH = path.resolve(
  path.dirname(new URL(import.meta.url).pathname),
  '../../REKAP NOTE 26_27.xlsx',
);

export interface RekapNoteCriteria {
  score0Bab: number;
  score1Bab: number;
  score2Bab: number;
  score3Bab: number;
  okeBonus: number;
  greenBlockScore: number;
  useDadakanOverride: boolean;
  dadakanScore: number;
  copyTeacherNotes: boolean;
  addMissingStudents: boolean;
  syncToOrek2anExcel: boolean;
}

export const DEFAULT_REKAP_CRITERIA: RekapNoteCriteria = {
  score0Bab: 0,
  score1Bab: 30,
  score2Bab: 60,
  score3Bab: 80,
  okeBonus: 10,
  greenBlockScore: 98,
  useDadakanOverride: true,
  dadakanScore: 75,
  copyTeacherNotes: true,
  addMissingStudents: true,
  syncToOrek2anExcel: true,
};

export interface RawRekapNoteRow {
  className: string;
  noUrut: number;
  nis: string;
  name: string;
  bab1: boolean;
  bab2: boolean;
  bab3: boolean;
  babCount: number;
  oke: boolean;
  hasGreenBlock: boolean;
  teacherNote: string;
}

export interface EvaluatedRekapNoteRow extends RawRekapNoteRow {
  score: number;
  category: string;
  matchedStudentId: number | null;
  action: 'update' | 'create';
}

function isGreenHex(rgbRaw: unknown): boolean {
  if (typeof rgbRaw !== 'string') return false;
  const hex = rgbRaw.trim().replace(/^#/, '').toUpperCase();
  const clean = hex.length === 8 ? hex.slice(2) : hex;
  if (clean.length !== 6) return false;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  if ([r, g, b].some((n) => Number.isNaN(n))) return false;
  return g >= 160 && g > r + 35 && g > b + 35;
}

function cellHasGreenFill(cell: XLSX.CellObject | undefined): boolean {
  if (!cell || !cell.s) return false;
  const style = cell.s as {
    patternType?: string;
    fgColor?: { rgb?: string };
    bgColor?: { rgb?: string };
  };
  if (style.patternType === 'none') return false;
  return isGreenHex(style.fgColor?.rgb) || isGreenHex(style.bgColor?.rgb);
}

export function normalizeNoteSheetName(sheetName: string): string {
  return sheetName.trim().replace(/\./g, '-').replace(/\s+/g, '');
}

export function parseRekapNoteWorkbook(
  filePathOrBuffer: string | Buffer = WORKSPACE_REKAP_NOTE_PATH,
): RawRekapNoteRow[] {
  const buf =
    typeof filePathOrBuffer === 'string'
      ? fs.readFileSync(filePathOrBuffer)
      : filePathOrBuffer;

  if (!buf || buf.length === 0) {
    throw new Error('File REKAP NOTE kosong atau tidak dapat dibaca.');
  }

  const wb = XLSX.read(buf, { type: 'buffer', cellStyles: true });
  const result: RawRekapNoteRow[] = [];

  for (const sheetName of wb.SheetNames) {
    const ws = wb.Sheets[sheetName];
    if (!ws || !ws['!ref']) continue;
    const range = XLSX.utils.decode_range(ws['!ref']);
    const className = normalizeNoteSheetName(sheetName);

    for (let r = 17; r <= range.e.r + 1; r++) {
      const noCell = ws[`A${r}`];
      const nameCell = ws[`D${r}`];
      const noVal = noCell?.v;
      const numNo = typeof noVal === 'number' ? noVal : Number(noVal);
      if (!Number.isFinite(numNo) || numNo <= 0) continue;

      const rawName = nameCell?.v ? String(nameCell.v).trim() : '';
      if (!rawName) continue;

      const nisVal = ws[`B${r}`]?.v;
      const nis = nisVal !== undefined && nisVal !== null ? String(Math.trunc(Number(nisVal)) || nisVal) : '';

      const bab1 = ws[`G${r}`]?.v === true;
      const bab2 = ws[`H${r}`]?.v === true;
      const bab3 = ws[`I${r}`]?.v === true;
      const babCount = (bab1 ? 1 : 0) + (bab2 ? 1 : 0) + (bab3 ? 1 : 0);
      const oke = ws[`J${r}`]?.v === true;

      const hasGreenBlock =
        cellHasGreenFill(ws[`K${r}`]) ||
        cellHasGreenFill(ws[`J${r}`]) ||
        cellHasGreenFill(ws[`L${r}`]);

      const notesParts: string[] = [];
      for (const col of ['K', 'L', 'M', 'N']) {
        const v = ws[`${col}${r}`]?.v;
        if (v !== undefined && v !== null) {
          const s = String(v).trim();
          if (s && !s.startsWith('#ERROR')) notesParts.push(s);
        }
      }

      result.push({
        className,
        noUrut: Math.trunc(numNo),
        nis,
        name: rawName,
        bab1,
        bab2,
        bab3,
        babCount,
        oke,
        hasGreenBlock,
        teacherNote: notesParts.join('; '),
      });
    }
  }

  return result;
}

export function evaluateRekapNoteRow(
  row: RawRekapNoteRow,
  criteria: RekapNoteCriteria,
): { score: number; category: string } {
  const baseByBab: Record<number, number> = {
    0: criteria.score0Bab,
    1: criteria.score1Bab,
    2: criteria.score2Bab,
    3: criteria.score3Bab,
  };

  let score = baseByBab[row.babCount] ?? criteria.score0Bab;
  const isDadakan = /ddkn|dadakan/i.test(row.teacherNote);

  let category = `${row.babCount} BAB`;

  if (criteria.useDadakanOverride && isDadakan) {
    score = criteria.dadakanScore;
    category = 'Lengkap Dadakan';
  }

  if (row.oke) {
    score = Math.min(100, score + criteria.okeBonus);
    if (!isDadakan || !criteria.useDadakanOverride) {
      category = `${row.babCount} BAB + OKE`;
    } else {
      category = 'Lengkap Dadakan + OKE';
    }
  }

  if (row.hasGreenBlock) {
    score = Math.max(score, criteria.greenBlockScore);
    category = 'Blok Hijau (Bagus)';
  }

  const clamped = Math.max(0, Math.min(100, Math.round(score)));
  return { score: clamped, category };
}

export function getSavedRekapCriteria(db: DatabaseSync): RekapNoteCriteria {
  const row = db
    .prepare("SELECT value_json FROM app_settings WHERE key = 'rekap_note_criteria'")
    .get() as { value_json: string } | undefined;
  if (!row) return { ...DEFAULT_REKAP_CRITERIA };
  try {
    return { ...DEFAULT_REKAP_CRITERIA, ...(JSON.parse(row.value_json) as Partial<RekapNoteCriteria>) };
  } catch {
    return { ...DEFAULT_REKAP_CRITERIA };
  }
}

export function saveRekapCriteria(db: DatabaseSync, criteria: RekapNoteCriteria): void {
  db.prepare(`
    INSERT INTO app_settings (key, value_json)
    VALUES ('rekap_note_criteria', ?)
    ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json
  `).run(JSON.stringify(criteria));
}

export function previewRekapNoteConversion(
  db: DatabaseSync,
  criteria: RekapNoteCriteria,
  customBuffer?: Buffer,
) {
  const rawRows = parseRekapNoteWorkbook(customBuffer ?? WORKSPACE_REKAP_NOTE_PATH);
  const classes = db.prepare('SELECT id, name FROM classes').all() as Array<{
    id: number;
    name: string;
  }>;
  const classIdByName = new Map(classes.map((c) => [c.name, c.id]));

  const studentLookup = new Map<string, number>();
  const allStudents = db
    .prepare('SELECT s.id, s.name, c.name as class_name FROM students s JOIN classes c ON c.id = s.class_id')
    .all() as Array<{ id: number; name: string; class_name: string }>;
  for (const st of allStudents) {
    studentLookup.set(`${st.class_name}::${normalizeStudentName(st.name)}`, st.id);
  }

  const countsByCategory: Record<string, number> = {};
  const rows: EvaluatedRekapNoteRow[] = rawRows.map((r) => {
    const { score, category } = evaluateRekapNoteRow(r, criteria);
    countsByCategory[category] = (countsByCategory[category] ?? 0) + 1;
    const matchedStudentId =
      studentLookup.get(`${r.className}::${normalizeStudentName(r.name)}`) ?? null;
    return {
      ...r,
      score,
      category,
      matchedStudentId,
      action: matchedStudentId ? 'update' : 'create',
    };
  });

  const avgScore =
    rows.length > 0
      ? Math.round((rows.reduce((acc, r) => acc + r.score, 0) / rows.length) * 10) / 10
      : 0;

  return {
    summary: {
      totalRows: rows.length,
      matchedCount: rows.filter((r) => r.matchedStudentId !== null).length,
      unmatchedCount: rows.filter((r) => r.matchedStudentId === null).length,
      greenCount: rows.filter((r) => r.hasGreenBlock).length,
      okeCount: rows.filter((r) => r.oke).length,
      zeroCount: rows.filter((r) => r.score === 0).length,
      avgScore,
      countsByCategory,
      knownClasses: classIdByName.size,
    },
    rows,
  };
}

function syncNs2ToOrek2anExcel(
  orekPath: string,
  rows: EvaluatedRekapNoteRow[],
  addMissingStudents: boolean,
): { updatedCells: number; addedStudentsInExcel: number } {
  if (!fs.existsSync(orekPath)) {
    throw new Error(`File Orek2an tidak ditemukan: ${orekPath}`);
  }

  const tmpJson = path.join(os.tmpdir(), `rekap_ns2_${Date.now()}.json`);
  fs.writeFileSync(
    tmpJson,
    JSON.stringify({
      addMissingStudents,
      items: rows.map((r) => ({
        className: r.className,
        name: r.name,
        normName: normalizeStudentName(r.name),
        score: r.score,
      })),
    }),
  );

  const pyScript = `
import sys, json, zipfile, re, html, shutil, xml.etree.ElementTree as ET

orek_path, json_path = sys.argv[1], sys.argv[2]
payload = json.load(open(json_path, encoding='utf8'))
add_missing = payload['addMissingStudents']

by_class = {}
for it in payload['items']:
    by_class.setdefault(it['className'], []).append(it)

def norm_sheet(s):
    return re.sub(r'\\s+', '', re.sub(r'\\s*\\((\\d+)\\)', r'-\\1', s.strip()))

def norm_student(s):
    return re.sub(r'\\s+', ' ', s.strip()).upper()

zin = zipfile.ZipFile(orek_path, 'r')
wb_xml = ET.fromstring(zin.read('xl/workbook.xml'))
rels_xml = ET.fromstring(zin.read('xl/_rels/workbook.xml.rels'))
rid_to_target = {rel.attrib['Id']: 'xl/' + rel.attrib['Target'].lstrip('/') for rel in rels_xml}

shared_strings = []
if 'xl/sharedStrings.xml' in zin.namelist():
    ss_xml = ET.fromstring(zin.read('xl/sharedStrings.xml'))
    ns_ss = {'m': 'http://schemas.openxmlformats.org/spreadsheetml/2006/main'}
    for si in ss_xml.findall('m:si', ns_ss):
        shared_strings.append(''.join(t.text or '' for t in si.findall('.//m:t', ns_ss)))

target_to_class = {}
for sh in wb_xml.findall('.//{http://schemas.openxmlformats.org/spreadsheetml/2006/main}sheet'):
    name = sh.attrib['name']
    if 'baca' in name.lower():
        continue
    rid = sh.attrib['{http://schemas.openxmlformats.org/officeDocument/2006/relationships}id']
    target_to_class[rid_to_target[rid]] = norm_sheet(name)

updated_cells = 0
added_excel = 0
tmp_out = orek_path + '.tmp_ns2'
zout = zipfile.ZipFile(tmp_out, 'w', zipfile.ZIP_DEFLATED)

for info in zin.infolist():
    data = zin.read(info.filename)
    if info.filename in target_to_class:
        cname = target_to_class[info.filename]
        items = by_class.get(cname, [])
        score_map = {it['normName']: it for it in items}
        s = data.decode('utf8')
        matched_norms = set()

        for r in range(9, 52):
            mb = re.search(rf'<c r="B{r}"([^>]*)>(.*?)</c>', s, re.S)
            if not mb:
                continue
            attrs, inner = mb.group(1), mb.group(2)
            st_name = None
            if 't="inlineStr"' in attrs:
                mt = re.search(r'<t[^>]*>(.*?)</t>', inner, re.S)
                if mt:
                    st_name = html.unescape(mt.group(1))
            elif 't="s"' in attrs:
                mv = re.search(r'<v>(\\d+)</v>', inner)
                if mv and int(mv.group(1)) < len(shared_strings):
                    st_name = shared_strings[int(mv.group(1))]
            if not st_name:
                continue
            nn = norm_student(st_name)
            if nn in score_map:
                matched_norms.add(nn)
                sc = score_map[nn]['score']
                pat_d = re.compile(rf'<c r="D{r}"( s="\\d+")?(?:/>|><v>[^<]*</v></c>)')
                if pat_d.search(s):
                    s = pat_d.sub(lambda m: f'<c r="D{r}"{m.group(1) or ""}><v>{sc}</v></c>', s, 1)
                    updated_cells += 1

        if add_missing:
            unmatched = [it for it in items if it['normName'] not in matched_norms]
            for it in unmatched:
                for r in range(9, 52):
                    pat_empty_b = re.compile(rf'<c r="B{r}"( s="\\d+")?/>')
                    pat_d = re.compile(rf'<c r="D{r}"( s="\\d+")?(?:/>|><v>[^<]*</v></c>)')
                    if pat_empty_b.search(s) and pat_d.search(s):
                        esc_nm = html.escape(it['name'], quote=False)
                        s = pat_empty_b.sub(lambda m: f'<c r="B{r}"{m.group(1) or ""} t="inlineStr"><is><t>{esc_nm}</t></is></c>', s, 1)
                        s = pat_d.sub(lambda m: f'<c r="D{r}"{m.group(1) or ""}><v>{it["score"]}</v></c>', s, 1)
                        added_excel += 1
                        updated_cells += 1
                        break

        data = s.encode('utf8')
    elif info.filename == 'xl/workbook.xml':
        txt = data.decode('utf8')
        if 'fullCalcOnLoad="1"' not in txt:
            txt = txt.replace('<calcPr ', '<calcPr fullCalcOnLoad="1" ')
        data = txt.encode('utf8')

    zout.writestr(info, data)

zout.close()
zin.close()
shutil.move(tmp_out, orek_path)
print(json.dumps({'updatedCells': updated_cells, 'addedStudentsInExcel': added_excel}))
`;

  try {
    const stdout = execFileSync('python3', ['-c', pyScript, orekPath, tmpJson], {
      encoding: 'utf8',
    });
    return JSON.parse(stdout.trim()) as { updatedCells: number; addedStudentsInExcel: number };
  } finally {
    if (fs.existsSync(tmpJson)) fs.unlinkSync(tmpJson);
  }
}

export function applyRekapNoteConversion(
  db: DatabaseSync,
  criteria: RekapNoteCriteria,
  customBuffer?: Buffer,
) {
  saveRekapCriteria(db, criteria);
  const { rows, summary } = previewRekapNoteConversion(db, criteria, customBuffer);

  const classes = db.prepare('SELECT id, name FROM classes').all() as Array<{
    id: number;
    name: string;
  }>;
  const classIdByName = new Map(classes.map((c) => [c.name, c.id]));

  let updatedInDb = 0;
  let createdInDb = 0;

  db.exec('BEGIN;');
  try {
    const getMaxNo = db.prepare(
      'SELECT COALESCE(MAX(no_urut), 0) as m FROM students WHERE class_id = ?',
    );
    const insertStudent = db.prepare(
      'INSERT INTO students (class_id, no_urut, name, notes) VALUES (?, ?, ?, ?) RETURNING id',
    );
    const getStudentNotes = db.prepare('SELECT notes FROM students WHERE id = ?');
    const updateStudentNotes = db.prepare('UPDATE students SET notes = ? WHERE id = ?');
    const upsertNs2 = db.prepare(`
      INSERT INTO scores (student_id, component, raw_score, source, status)
      VALUES (?, 'ns2', ?, 'rekap_note', ?)
      ON CONFLICT(student_id, component) DO UPDATE SET
        raw_score = excluded.raw_score,
        source = 'rekap_note',
        status = excluded.status,
        updated_at = CURRENT_TIMESTAMP
    `);

    for (const r of rows) {
      const classId = classIdByName.get(r.className);
      if (!classId) continue;

      let studentId = r.matchedStudentId;
      const noteBadge = [
        r.hasGreenBlock ? '[Catatan Bagus - Blok Hijau]' : '',
        r.teacherNote,
      ]
        .filter(Boolean)
        .join(' ');

      if (!studentId) {
        if (!criteria.addMissingStudents) continue;
        const maxRow = getMaxNo.get(classId) as { m: number };
        const ins = insertStudent.get(
          classId,
          maxRow.m + 1,
          r.name,
          criteria.copyTeacherNotes ? noteBadge : '',
        ) as { id: number };
        studentId = ins.id;
        createdInDb++;
      } else {
        updatedInDb++;
        if (criteria.copyTeacherNotes && noteBadge) {
          const cur = getStudentNotes.get(studentId) as { notes: string } | undefined;
          const existingNote = (cur?.notes ?? '').trim();
          if (!existingNote) {
            updateStudentNotes.run(noteBadge, studentId);
          } else if (!existingNote.includes(noteBadge)) {
            updateStudentNotes.run(`${existingNote} | ${noteBadge}`, studentId);
          }
        }
      }

      upsertNs2.run(studentId, r.score, r.category);
    }

    db.exec('COMMIT;');
  } catch (err) {
    db.exec('ROLLBACK;');
    throw err;
  }

  let excelResult = { updatedCells: 0, addedStudentsInExcel: 0 };
  if (criteria.syncToOrek2anExcel) {
    excelResult = syncNs2ToOrek2anExcel(
      WORKSPACE_OREK_PATH,
      rows,
      criteria.addMissingStudents,
    );
  }

  return {
    ok: true,
    updatedInDb,
    createdInDb,
    ...excelResult,
    summary,
  };
}
