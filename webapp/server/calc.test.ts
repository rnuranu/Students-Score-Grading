import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyAdjustment,
  computeClassSheet,
  roundExcel,
  type AdjustmentRule,
  type ClassRecord,
  type StudentRecord,
  type ScoreRecord,
} from './calc.ts';
import { DEFAULT_NS_CONFIG } from './db.ts';
import {
  DEFAULT_REKAP_CRITERIA,
  evaluateRekapNoteRow,
  parseRekapNoteWorkbook,
} from './rekapNote.ts';

const excelExactClass: ClassRecord = {
  id: 1,
  name: 'X-1',
  original_sheet_name: 'X(1)',
  grade_level: 'X',
  subject: 'KKA',
  semester: 'S1 2026/2027',
  kkm: 75,
  weight_rerata: 3,
  weight_sas: 1,
  use_ns3_as_sas: 1,
  denom_mode: 'fixed',
  sas_mode: 'excel_exact',
  ns_config_json: JSON.stringify(DEFAULT_NS_CONFIG),
};

test('roundExcel: matches Excel half-away-from-zero ROUND(x, 0)', () => {
  assert.equal(roundExcel(42.5), 43);
  assert.equal(roundExcel(63.5), 64);
  assert.equal(roundExcel(42.333), 42);
  assert.equal(roundExcel(31.5), 32);
});

test('applyAdjustment: floor KKM preserves null when apply_to_empty=0', () => {
  const rule: AdjustmentRule = {
    scope: 'global',
    target_component: 'ns1',
    mode: 'floor',
    min_target: 75,
    max_target: 100,
    source_min: null,
    source_max: null,
    apply_to_empty: 0,
    active: 1,
  };
  assert.equal(applyAdjustment(null, rule, { min: 0, max: 100 }), null);
  assert.equal(applyAdjustment(40, rule, { min: 0, max: 100 }), 75);
  assert.equal(applyAdjustment(82, rule, { min: 0, max: 100 }), 82);
});

test('applyAdjustment: linear scaling maps min..max and handles min===max', () => {
  const rule: AdjustmentRule = {
    scope: 'global',
    target_component: 'final_score',
    mode: 'linear',
    min_target: 75,
    max_target: 95,
    source_min: null,
    source_max: null,
    apply_to_empty: 0,
    active: 1,
  };
  assert.equal(applyAdjustment(20, rule, { min: 20, max: 80 }), 75);
  assert.equal(applyAdjustment(80, rule, { min: 20, max: 80 }), 95);
  assert.equal(applyAdjustment(50, rule, { min: 20, max: 80 }), 85);
  assert.equal(applyAdjustment(50, rule, { min: 50, max: 50 }), 75);
});

test('applyAdjustment: piecewise anti-bunching, root, boost, exclude_zero, and never_decrease guards', () => {
  // 1. Piecewise (Anti-Numpuk KKM): <75 -> [75..82], >=75 -> [83..95]
  const pwRule: AdjustmentRule = {
    scope: 'global',
    target_component: 'final_score',
    mode: 'piecewise',
    min_target: 75,
    mid_target: 82,
    max_target: 95,
    source_min: null,
    source_max: null,
    apply_to_empty: 0,
    never_decrease: 1,
    exclude_zero: 1,
    active: 1,
  };
  const range = { min: 0, minNonZero: 30, max: 90 };
  // Zero preserved!
  assert.equal(applyAdjustment(0, pwRule, range, 75), 0);
  // Lowest non-zero (30) maps to 75, 52 maps between 75..82, 74 maps to 82 (no bunching!)
  assert.equal(applyAdjustment(30, pwRule, range, 75), 75);
  assert.equal(applyAdjustment(52, pwRule, range, 75), 79);
  assert.equal(applyAdjustment(74, pwRule, range, 75), 82);
  // >= KKM: 75 maps to 83, 90 maps to 95
  assert.equal(applyAdjustment(75, pwRule, range, 75), 83);
  assert.equal(applyAdjustment(90, pwRule, range, 75), 95);
  // High score above max_target (98 > 95) NEVER decreases when never_decrease=1!
  assert.equal(applyAdjustment(98, pwRule, range, 75), 98);

  // 2. Root curve (10 * sqrt(x))
  const rootRule: AdjustmentRule = {
    ...pwRule,
    mode: 'root',
    min_target: 0,
    max_target: 100,
  };
  assert.equal(applyAdjustment(49, rootRule, range, 75), 70);
  assert.equal(applyAdjustment(64, rootRule, range, 75), 80);
  assert.equal(applyAdjustment(81, rootRule, range, 75), 90);

  // 3. Boost (+10 points)
  const boostRule: AdjustmentRule = {
    ...pwRule,
    mode: 'boost',
    boost_points: 10,
    min_target: 0,
    max_target: 96,
  };
  assert.equal(applyAdjustment(0, boostRule, range, 75), 0);
  assert.equal(applyAdjustment(65, boostRule, range, 75), 75);
  assert.equal(applyAdjustment(90, boostRule, range, 75), 96);
  // Raw 98 stays 98 due to never_decrease=1
  assert.equal(applyAdjustment(98, boostRule, range, 75), 98);
});

test('computeClassSheet: exact parity with Excel Orek2an (X(1) Row 9 ADONIA NAJLA YASRONI after SAS moved to Z)', () => {
  const students: StudentRecord[] = [
    { id: 1, class_id: 1, no_urut: 1, name: 'ADONIA NAJLA YASRONI', notes: '' },
  ];
  // Excel X(1) row 9: NS1=77 (bobot 1), NS2=90 (bobot 1), NS3=null (bobot kosong), Z9 (N SAS/SAT)=50
  // X7=2, X9=167, W9=ROUND((77+90)/2,0)=84, Y9=ROUND(167/2,0)=84, AA9=ROUND((3*84+1*50)/4,0)=ROUND(302/4,0)=76
  const scores: ScoreRecord[] = [
    { student_id: 1, component: 'ns1', raw_score: 77, manual_override: null, source: 'test', status: '' },
    { student_id: 1, component: 'ns2', raw_score: 90, manual_override: null, source: 'test', status: '' },
    { student_id: 1, component: 'sas_akhir', raw_score: 50, manual_override: null, source: 'test', status: '' },
  ];

  const res = computeClassSheet(excelExactClass, students, scores, [], 30);
  assert.equal(res.rows[0].bobotNsTotal, 2);
  assert.equal(res.rows[0].jumlahBobotNsRaw, 167);
  assert.equal(res.rows[0].ptsRaw, 84);
  assert.equal(res.rows[0].rerataRaw, 84);
  assert.equal(res.rows[0].sasEffRaw, 50);
  assert.equal(res.rows[0].finalRaw, 76);
});

test('computeClassSheet: anomaly detection with N SAS/SAT (sas_akhir)', () => {
  const students: StudentRecord[] = [
    { id: 1, class_id: 1, no_urut: 1, name: 'SISWA A', notes: '' },
    { id: 2, class_id: 1, no_urut: 2, name: 'SISWA B', notes: '' },
    { id: 3, class_id: 1, no_urut: 3, name: 'SISWA C', notes: '' },
  ];
  const scores: ScoreRecord[] = [
    { student_id: 1, component: 'ns1', raw_score: 77, manual_override: null, source: 'test', status: '' },
    { student_id: 1, component: 'ns2', raw_score: 80, manual_override: null, source: 'test', status: '' },
    { student_id: 1, component: 'sas_akhir', raw_score: 50, manual_override: null, source: 'test', status: '' },
    { student_id: 2, component: 'ns1', raw_score: 0, manual_override: null, source: 'test', status: '' },
    { student_id: 2, component: 'sas_akhir', raw_score: 80, manual_override: null, source: 'test', status: '' },
    { student_id: 3, component: 'ns1', raw_score: 90, manual_override: null, source: 'test', status: '' },
  ];

  const res = computeClassSheet(excelExactClass, students, scores, [], 30);
  assert.equal(res.rows[0].rerataRaw, 79);
  assert.ok(res.rows[1].anomalies.some((a) => a.type === 'zero_score'));
  assert.ok(res.rows[1].anomalies.some((a) => a.type === 'extreme_gap'));
  assert.ok(res.rows[2].anomalies.some((a) => a.type === 'missing_sas'));
  assert.ok(res.rows[2].anomalies.some((a) => a.type === 'only_one_exam'));
  assert.ok(res.stats.medianRaw !== null);
  assert.ok(res.stats.stdDevRaw !== null);
});

test('computeClassSheet: final_score manual_override wins over katrol adjustment rule', () => {
  const students: StudentRecord[] = [
    { id: 1, class_id: 1, no_urut: 1, name: 'SISWA A', notes: '' },
    { id: 2, class_id: 1, no_urut: 2, name: 'SISWA B', notes: '' },
  ];
  const scores: ScoreRecord[] = [
    { student_id: 1, component: 'ns1', raw_score: 50, manual_override: null, source: 'test', status: '' },
    { student_id: 1, component: 'ns2', raw_score: 50, manual_override: null, source: 'test', status: '' },
    { student_id: 1, component: 'sas_akhir', raw_score: 50, manual_override: null, source: 'test', status: '' },
    // Override final_score student 1 down from katrol 90 to 80
    { student_id: 1, component: 'final_score', raw_score: null, manual_override: 80, source: 'manual', status: '' },
    { student_id: 2, component: 'ns1', raw_score: 50, manual_override: null, source: 'test', status: '' },
    { student_id: 2, component: 'ns2', raw_score: 50, manual_override: null, source: 'test', status: '' },
    { student_id: 2, component: 'sas_akhir', raw_score: 50, manual_override: null, source: 'test', status: '' },
  ];
  const floor90: AdjustmentRule = {
    scope: 'global',
    target_component: 'final_score',
    mode: 'floor',
    min_target: 90,
    max_target: 100,
    source_min: null,
    source_max: null,
    apply_to_empty: 0,
    never_decrease: 1,
    exclude_zero: 1,
    active: 1,
  };
  const res = computeClassSheet(excelExactClass, students, scores, [floor90], 30);
  assert.equal(res.rows[0].finalRaw, 50);
  assert.equal(res.rows[0].finalManualOverride, 80);
  assert.equal(res.rows[0].finalAdj, 80);
  assert.equal(res.rows[1].finalManualOverride, null);
  assert.equal(res.rows[1].finalAdj, 90);
});

test('rekapNote: parses 493 students, 5 green blocks, and evaluates Skala Murni 0-100 accurately', () => {
  const rows = parseRekapNoteWorkbook();
  assert.equal(rows.length, 493);
  const greenRows = rows.filter((r) => r.hasGreenBlock);
  assert.equal(greenRows.length, 5);

  // 0 BAB -> 0
  assert.equal(
    evaluateRekapNoteRow(
      {
        className: 'X-1',
        noUrut: 1,
        nis: '1',
        name: 'A',
        bab1: false,
        bab2: false,
        bab3: false,
        babCount: 0,
        oke: false,
        hasGreenBlock: false,
        teacherNote: '',
      },
      DEFAULT_REKAP_CRITERIA,
    ).score,
    0,
  );

  // 1 BAB -> 30, 2 BAB -> 60, 3 BAB -> 80, 3 BAB + OKE -> 90, Blok Hijau -> 98
  assert.equal(
    evaluateRekapNoteRow(
      {
        className: 'X-1',
        noUrut: 2,
        nis: '2',
        name: 'B',
        bab1: true,
        bab2: true,
        bab3: true,
        babCount: 3,
        oke: true,
        hasGreenBlock: false,
        teacherNote: '',
      },
      DEFAULT_REKAP_CRITERIA,
    ).score,
    90,
  );

  assert.equal(
    evaluateRekapNoteRow(
      {
        className: 'XI-12',
        noUrut: 2,
        nis: '3',
        name: 'ADAM',
        bab1: true,
        bab2: true,
        bab3: true,
        babCount: 3,
        oke: true,
        hasGreenBlock: true,
        teacherNote: '',
      },
      DEFAULT_REKAP_CRITERIA,
    ).score,
    98,
  );

  // "lengap tapi ddkn" -> 75
  assert.equal(
    evaluateRekapNoteRow(
      {
        className: 'X-1',
        noUrut: 7,
        nis: '7',
        name: 'BIMATA',
        bab1: false,
        bab2: false,
        bab3: false,
        babCount: 0,
        oke: false,
        hasGreenBlock: false,
        teacherNote: 'lengap tapi ddkn',
      },
      DEFAULT_REKAP_CRITERIA,
    ).score,
    75,
  );
});
