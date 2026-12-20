import type { NsConfigItem } from './db.ts';

export const NS_KEYS = [
  'ns1',
  'ns2',
  'ns3',
  'ns4',
  'ns5',
  'ns6',
  'ns7',
  'ns8',
  'ns9',
  'ns10',
] as const;

export type ScoreComponent = (typeof NS_KEYS)[number] | 'sas_akhir';
export type AdjustmentTarget = ScoreComponent | 'final_score';

export interface ClassRecord {
  id: number;
  name: string;
  original_sheet_name: string | null;
  grade_level: string;
  subject: string;
  semester: string;
  kkm: number;
  weight_rerata: number;
  weight_sas: number;
  use_ns3_as_sas: number;
  denom_mode: 'filled' | 'fixed';
  sas_mode?: 'excel_exact' | 'fallback_ns3';
  ns_config_json: string;
}

export interface StudentRecord {
  id: number;
  class_id: number;
  no_urut: number;
  name: string;
  notes: string;
}

export interface ScoreRecord {
  id?: number;
  student_id: number;
  component: AdjustmentTarget;
  raw_score: number | null;
  manual_override: number | null;
  source: string;
  status: string;
}

export type AdjustmentMode = 'none' | 'floor' | 'linear' | 'piecewise' | 'root' | 'boost';

export interface AdjustmentRule {
  id?: number;
  scope: string; // 'global' or String(class_id)
  target_component: AdjustmentTarget;
  mode: AdjustmentMode;
  min_target: number;
  mid_target?: number;
  max_target: number;
  boost_points?: number;
  source_min: number | null;
  source_max: number | null;
  apply_to_empty: number; // 0 or 1
  never_decrease?: number; // 0 or 1 (default 1)
  exclude_zero?: number; // 0 or 1 (default 1)
  active: number; // 0 or 1
}

export interface ComputedCell {
  raw: number | null;
  adjusted: number | null;
  manualOverride: number | null;
  isAdjusted: boolean;
  isManualOverride: boolean;
  status: string;
}

export interface ComputedStudentRow {
  studentId: number;
  noUrut: number;
  name: string;
  notes: string;
  cells: Record<ScoreComponent, ComputedCell>;
  bobotNsTotal: number; // X7
  jumlahBobotNsRaw: number | null; // X9 raw
  jumlahBobotNsAdj: number | null; // X9 adj
  ptsRaw: number | null; // W9
  ptsAdj: number | null;
  rerataRaw: number | null; // Y9
  rerataAdj: number | null;
  sasEffRaw: number | null; // Z9 effective
  sasEffAdj: number | null;
  finalRaw: number | null; // AA9
  finalAdj: number | null;
  finalIsAdjusted: boolean;
  finalManualOverride: number | null;
  anomalies: StudentAnomalyTag[];
}

export interface StudentAnomalyTag {
  type: AnomalyType;
  severity: 'high' | 'medium' | 'low';
  detail: string;
}

export type AnomalyType =
  | 'zero_score'
  | 'missing_ns1'
  | 'missing_sas'
  | 'only_one_exam'
  | 'extreme_gap'
  | 'below_kkm'
  | 'class_outlier';

export interface AnomalyItem {
  id: string;
  classId: number;
  className: string;
  studentId: number;
  studentName: string;
  type: AnomalyType;
  severity: 'high' | 'medium' | 'low';
  detail: string;
  ns1: number | null;
  ns2: number | null;
  sas: number | null;
  finalRaw: number | null;
  finalAdj: number | null;
}

export interface ClassStats {
  classId: number;
  className: string;
  gradeLevel: string;
  studentCount: number;
  kkm: number;
  filledCounts: Record<'ns1' | 'ns2' | 'ns3' | 'sas_akhir', number>;
  avgFinalRaw: number | null;
  avgFinalAdj: number | null;
  medianRaw: number | null;
  medianAdj: number | null;
  stdDevRaw: number | null;
  stdDevAdj: number | null;
  passRateRaw: number | null;
  passRateAdj: number | null;
  minFinalRaw: number | null;
  maxFinalRaw: number | null;
  minFinalAdj: number | null;
  maxFinalAdj: number | null;
  belowKkmRaw: number;
  belowKkmAdj: number;
  avgByComponent: {
    ns1: number | null;
    ns2: number | null;
    ns3: number | null;
    pts: number | null;
    rerata: number | null;
    sas_akhir: number | null;
  };
  distributionRaw: { lt60: number; b60_74: number; b75_84: number; b85_100: number };
  distributionAdj: { lt60: number; b60_74: number; b75_84: number; b85_100: number };
  anomalyCount: number;
}

export function roundExcel(val: number): number {
  return val >= 0 ? Math.floor(val + 0.5 + 1e-9) : Math.ceil(val - 0.5 - 1e-9);
}

export function calcAvg(arr: number[]): number | null {
  return arr.length > 0 ? Math.round((arr.reduce((a, b) => a + b, 0) / arr.length) * 10) / 10 : null;
}

export function calcMedian(arr: number[]): number | null {
  if (arr.length === 0) return null;
  const s = [...arr].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  const med = s.length % 2 === 1 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
  return Math.round(med * 10) / 10;
}

export function calcStdDev(arr: number[]): number | null {
  if (arr.length === 0) return null;
  const mean = arr.reduce((a, b) => a + b, 0) / arr.length;
  const variance = arr.reduce((acc, v) => acc + (v - mean) ** 2, 0) / arr.length;
  return Math.round(Math.sqrt(variance) * 10) / 10;
}

export function applyAdjustment(
  raw: number | null,
  rule: AdjustmentRule | undefined,
  autoRange: { min: number; max: number; minNonZero?: number },
  kkm = 75,
): number | null {
  if (!rule || !rule.active || rule.mode === 'none') {
    return raw;
  }
  if (raw === null) {
    return rule.apply_to_empty ? roundExcel(rule.min_target) : null;
  }

  const excludeZero = rule.exclude_zero !== undefined ? rule.exclude_zero === 1 : true;
  if (raw === 0 && excludeZero) {
    return 0;
  }

  const neverDecrease = rule.never_decrease !== undefined ? rule.never_decrease === 1 : true;
  const effectiveAutoMin =
    excludeZero && autoRange.minNonZero !== undefined ? autoRange.minNonZero : autoRange.min;
  const sMin =
    rule.source_min !== null && rule.source_min !== undefined ? rule.source_min : effectiveAutoMin;
  const sMax =
    rule.source_max !== null && rule.source_max !== undefined ? rule.source_max : autoRange.max;

  let result = raw;

  if (rule.mode === 'floor') {
    result = raw < rule.min_target ? roundExcel(rule.min_target) : raw;
  } else if (rule.mode === 'linear') {
    if (sMax <= sMin) {
      result = roundExcel(rule.min_target);
    } else {
      const scaled =
        rule.min_target + ((raw - sMin) / (sMax - sMin)) * (rule.max_target - rule.min_target);
      const low = Math.min(rule.min_target, rule.max_target);
      const high = Math.max(rule.min_target, rule.max_target);
      result = roundExcel(Math.max(low, Math.min(high, scaled)));
    }
  } else if (rule.mode === 'piecewise') {
    // Anti-numpuk KKM:
    // Nilai < KKM dipetakan merata ke [min_target .. mid_target]
    // Nilai >= KKM dipetakan merata ke [mid_target + 1 .. max_target]
    const lowTarget = rule.min_target;
    const highTarget = Math.max(lowTarget, rule.max_target);
    const defaultMid = Math.min(
      highTarget,
      lowTarget + Math.round((highTarget - lowTarget) * 0.4),
    );
    const midTarget = Math.max(
      lowTarget,
      Math.min(highTarget, rule.mid_target ?? defaultMid),
    );

    if (raw < kkm) {
      const lowerCeil = Math.max(sMin, kkm - 1);
      if (lowerCeil <= sMin) {
        result = roundExcel(midTarget);
      } else {
        const t = Math.max(0, Math.min(1, (raw - sMin) / (lowerCeil - sMin)));
        result = roundExcel(lowTarget + t * (midTarget - lowTarget));
      }
    } else {
      const upperFloor = Math.min(highTarget, midTarget + (highTarget > midTarget ? 1 : 0));
      const effMax = Math.max(kkm, sMax);
      if (effMax <= kkm) {
        result = roundExcel(upperFloor);
      } else {
        const t = Math.max(0, Math.min(1, (raw - kkm) / (effMax - kkm)));
        result = roundExcel(upperFloor + t * (highTarget - upperFloor));
      }
    }
  } else if (rule.mode === 'root') {
    // Kurva Akar: 10 * sqrt(raw) = 100 * sqrt(raw / 100)
    const curved = 100 * Math.sqrt(Math.max(0, raw) / 100);
    const clampedHigh = rule.max_target > 0 ? Math.min(rule.max_target, curved) : curved;
    const clampedLow = rule.min_target > 0 ? Math.max(rule.min_target, clampedHigh) : clampedHigh;
    result = roundExcel(clampedLow);
  } else if (rule.mode === 'boost') {
    const bonus = rule.boost_points ?? 10;
    const maxCap = rule.max_target > 0 ? rule.max_target : 100;
    let boosted = Math.min(maxCap, raw + bonus);
    if (rule.min_target > 0 && boosted < rule.min_target) {
      boosted = rule.min_target;
    }
    result = roundExcel(boosted);
  }

  if (neverDecrease && result < raw) {
    result = raw;
  }
  return Math.max(0, Math.min(100, result));
}

export function resolveRule(
  rules: AdjustmentRule[],
  classId: number,
  component: AdjustmentTarget,
): AdjustmentRule | undefined {
  const classRule = rules.find(
    (r) => r.scope === String(classId) && r.target_component === component && r.active === 1,
  );
  if (classRule) return classRule;
  return rules.find(
    (r) => r.scope === 'global' && r.target_component === component && r.active === 1,
  );
}

export function parseNsConfig(jsonStr: string): NsConfigItem[] {
  try {
    return JSON.parse(jsonStr) as NsConfigItem[];
  } catch {
    return [];
  }
}

export function computeClassSheet(
  cls: ClassRecord,
  students: StudentRecord[],
  scores: ScoreRecord[],
  rules: AdjustmentRule[],
  gapThreshold = 30,
): {
  nsConfig: NsConfigItem[];
  rows: ComputedStudentRow[];
  stats: ClassStats;
  anomalies: AnomalyItem[];
} {
  const nsConfig = parseNsConfig(cls.ns_config_json);
  const sasMode = cls.sas_mode ?? (cls.use_ns3_as_sas === 0 ? 'excel_exact' : 'excel_exact');
  const scoreMap = new Map<string, ScoreRecord>();
  for (const s of scores) {
    scoreMap.set(`${s.student_id}:${s.component}`, s);
  }

  const allComponents: ScoreComponent[] = [...NS_KEYS, 'sas_akhir'];

  const componentRanges: Record<string, { min: number; max: number; minNonZero?: number }> = {};
  for (const comp of allComponents) {
    const vals: number[] = [];
    for (const st of students) {
      const rec = scoreMap.get(`${st.id}:${comp}`);
      if (rec && rec.raw_score !== null && rec.raw_score !== undefined) {
        vals.push(rec.raw_score);
      }
    }
    const nonZeroVals = vals.filter((v) => v > 0);
    componentRanges[comp] =
      vals.length > 0
        ? {
            min: Math.min(...vals),
            max: Math.max(...vals),
            minNonZero: nonZeroVals.length > 0 ? Math.min(...nonZeroVals) : Math.min(...vals),
          }
        : { min: 0, max: 100, minNonZero: 0 };
  }

  const activeNs = nsConfig.filter((c) => c.active);
  const fixedDenom = activeNs.reduce((acc, c) => acc + c.weight, 0); // X7

  const prelimRows = students.map((st) => {
    const cells = {} as Record<ScoreComponent, ComputedCell>;
    for (const comp of allComponents) {
      const rec = scoreMap.get(`${st.id}:${comp}`);
      const raw = rec?.raw_score ?? null;
      const manual = rec?.manual_override ?? null;
      const rule = resolveRule(rules, cls.id, comp);
      let adjusted: number | null;
      let isManualOverride = false;
      if (manual !== null && manual !== undefined) {
        adjusted = manual;
        isManualOverride = true;
      } else {
        adjusted = applyAdjustment(raw, rule, componentRanges[comp], cls.kkm);
      }
      const isAdjusted =
        adjusted !== null && (raw === null || Math.abs(adjusted - raw) > 1e-6);

      cells[comp] = {
        raw,
        adjusted,
        manualOverride: manual,
        isAdjusted,
        isManualOverride,
        status: rec?.status ?? '',
      };
    }

    // W9 = ROUND(AVERAGE(C9:L9), 0)
    const computePts = (useAdj: boolean): number | null => {
      const vals = NS_KEYS.map((k) => (useAdj ? cells[k].adjusted : cells[k].raw)).filter(
        (v): v is number => v !== null,
      );
      if (vals.length === 0) return null;
      return roundExcel(vals.reduce((a, b) => a + b, 0) / vals.length);
    };

    // X9 = SUM(M9:V9), Y9 = ROUND(X9 / X7, 0)
    const computeSumatif = (useAdj: boolean): { jml: number | null; rerata: number | null } => {
      let weightedSum = 0;
      let filledWeight = 0;
      let anyFilled = false;
      for (const cfg of activeNs) {
        const val = useAdj
          ? cells[cfg.key as ScoreComponent].adjusted
          : cells[cfg.key as ScoreComponent].raw;
        if (val !== null) {
          weightedSum += val * cfg.weight;
          filledWeight += cfg.weight;
          anyFilled = true;
        }
      }
      if (!anyFilled) return { jml: null, rerata: null };
      const denom = cls.denom_mode === 'fixed' ? (fixedDenom || filledWeight) : filledWeight;
      return {
        jml: Math.round(weightedSum * 10) / 10,
        rerata: roundExcel(weightedSum / denom),
      };
    };

    const ptsRaw = computePts(false);
    const ptsAdj = computePts(true);
    const sumRaw = computeSumatif(false);
    const sumAdj = computeSumatif(true);

    // Z9 (sas_akhir)
    const sasEffRaw =
      sasMode === 'excel_exact'
        ? cells.sas_akhir.raw
        : cells.sas_akhir.raw !== null
          ? cells.sas_akhir.raw
          : cells.ns3.raw;
    const sasEffAdj =
      sasMode === 'excel_exact'
        ? cells.sas_akhir.adjusted
        : cells.sas_akhir.adjusted !== null
          ? cells.sas_akhir.adjusted
          : cells.ns3.adjusted;

    // AA9 = ROUND((($Y$7 * Y9) + ($Z$7 * Z9)) / $AA$7, 0)
    const computeFinal = (rerata: number | null, sas: number | null): number | null => {
      const totalW = cls.weight_rerata + cls.weight_sas;
      if (totalW <= 0) return rerata;
      if (sasMode === 'excel_exact') {
        if (rerata === null && sas === null) return null;
        return roundExcel(((cls.weight_rerata * (rerata ?? 0)) + (cls.weight_sas * (sas ?? 0))) / totalW);
      } else {
        if (rerata === null && sas === null) return null;
        if (rerata !== null && sas === null) return rerata;
        if (rerata === null && sas !== null) return sas;
        return roundExcel(((cls.weight_rerata * rerata!) + (cls.weight_sas * sas!)) / totalW);
      }
    };

    const finalRaw = computeFinal(sumRaw.rerata, sasEffRaw);
    const finalBeforeRule = computeFinal(sumAdj.rerata, sasEffAdj);

    return {
      st,
      cells,
      jumlahBobotNsRaw: sumRaw.jml,
      jumlahBobotNsAdj: sumAdj.jml,
      ptsRaw,
      ptsAdj,
      rerataRaw: sumRaw.rerata,
      rerataAdj: sumAdj.rerata,
      sasEffRaw,
      sasEffAdj,
      finalRaw,
      finalBeforeRule,
    };
  });

  const finalVals = prelimRows
    .map((r) => r.finalBeforeRule)
    .filter((v): v is number => v !== null);
  const finalNonZero = finalVals.filter((v) => v > 0);
  const finalRange =
    finalVals.length > 0
      ? {
          min: Math.min(...finalVals),
          max: Math.max(...finalVals),
          minNonZero: finalNonZero.length > 0 ? Math.min(...finalNonZero) : Math.min(...finalVals),
        }
      : { min: 0, max: 100, minNonZero: 0 };
  const finalRule = resolveRule(rules, cls.id, 'final_score');

  const rows: ComputedStudentRow[] = prelimRows.map((p) => {
    // Override manual Nilai Akhir (disimpan sebagai component 'final_score') selalu menang atas katrol
    const finalOverrideRec = scoreMap.get(`${p.st.id}:final_score`);
    const finalManualOverride =
      finalOverrideRec && finalOverrideRec.manual_override !== null && finalOverrideRec.manual_override !== undefined
        ? finalOverrideRec.manual_override
        : null;
    const finalAdj =
      finalManualOverride !== null
        ? finalManualOverride
        : applyAdjustment(p.finalBeforeRule, finalRule, finalRange, cls.kkm);
    const finalIsAdjusted =
      finalAdj !== null &&
      (p.finalRaw === null || Math.abs(finalAdj - p.finalRaw) > 1e-6);

    return {
      studentId: p.st.id,
      noUrut: p.st.no_urut,
      name: p.st.name,
      notes: p.st.notes ?? '',
      cells: p.cells,
      bobotNsTotal: fixedDenom,
      jumlahBobotNsRaw: p.jumlahBobotNsRaw,
      jumlahBobotNsAdj: p.jumlahBobotNsAdj,
      ptsRaw: p.ptsRaw,
      ptsAdj: p.ptsAdj,
      rerataRaw: p.rerataRaw,
      rerataAdj: p.rerataAdj,
      sasEffRaw: p.sasEffRaw,
      sasEffAdj: p.sasEffAdj,
      finalRaw: p.finalRaw,
      finalAdj,
      finalIsAdjusted,
      finalManualOverride,
      anomalies: [],
    };
  });

  const finalRawList = rows.map((r) => r.finalRaw).filter((v): v is number => v !== null);
  const finalAdjList = rows.map((r) => r.finalAdj).filter((v): v is number => v !== null);

  const bucket = (arr: number[]) => ({
    lt60: arr.filter((v) => v < 60).length,
    b60_74: arr.filter((v) => v >= 60 && v < 75).length,
    b75_84: arr.filter((v) => v >= 75 && v < 85).length,
    b85_100: arr.filter((v) => v >= 85).length,
  });

  const avgFinalRaw = calcAvg(finalRawList);
  const avgFinalAdj = calcAvg(finalAdjList);

  // Anomaly Detection
  const anomalies: AnomalyItem[] = [];
  const pushAnomaly = (
    row: ComputedStudentRow,
    type: AnomalyType,
    severity: 'high' | 'medium' | 'low',
    detail: string,
  ) => {
    row.anomalies.push({ type, severity, detail });
    anomalies.push({
      id: `${cls.id}-${row.studentId}-${type}`,
      classId: cls.id,
      className: cls.name,
      studentId: row.studentId,
      studentName: row.name,
      type,
      severity,
      detail,
      ns1: row.cells.ns1.raw,
      ns2: row.cells.ns2.raw,
      sas: row.cells.sas_akhir.raw,
      finalRaw: row.finalRaw,
      finalAdj: row.finalAdj,
    });
  };

  for (const row of rows) {
    const ns1 = row.cells.ns1.raw;
    const sas = row.cells.sas_akhir.raw;

    const zeroComps: string[] = [];
    if (ns1 === 0) zeroComps.push('NS1');
    if (row.cells.ns2.raw === 0) zeroComps.push('NS2');
    if (row.cells.ns3.raw === 0) zeroComps.push('NS3');
    if (sas === 0) zeroComps.push('N SAS/SAT');
    if (zeroComps.length > 0) {
      pushAnomaly(row, 'zero_score', 'high', `Nilai 0 pada ${zeroComps.join(', ')}`);
    }

    if (ns1 === null && sas !== null) {
      pushAnomaly(row, 'only_one_exam', 'medium', `Hanya ada nilai SAS (${sas}), Pra-ASAS kosong`);
    } else if (ns1 !== null && sas === null) {
      pushAnomaly(row, 'only_one_exam', 'high', `Hanya ada Pra-ASAS (${ns1}), N SAS/SAT kosong`);
    }

    if (ns1 === null) {
      pushAnomaly(row, 'missing_ns1', 'low', 'NS1 (Pra-ASAS) belum terisi');
    }
    if (sas === null) {
      pushAnomaly(row, 'missing_sas', 'high', 'N SAS/SAT belum terisi');
    }

    if (ns1 !== null && sas !== null && Math.abs(ns1 - sas) >= gapThreshold) {
      const diff = sas - ns1;
      const dir = diff > 0 ? `naik +${diff}` : `turun ${diff}`;
      pushAnomaly(
        row,
        'extreme_gap',
        'medium',
        `Selisih ekstrem NS1 (${ns1}) → SAS (${sas}) [${dir}]`,
      );
    }

    const effFinal = row.finalAdj ?? row.finalRaw;
    if (effFinal !== null && effFinal < cls.kkm) {
      pushAnomaly(
        row,
        'below_kkm',
        'medium',
        `Nilai Akhir (${effFinal}) di bawah KKM (${cls.kkm})`,
      );
    }

    if (avgFinalRaw !== null && row.finalRaw !== null && avgFinalRaw - row.finalRaw >= 25) {
      pushAnomaly(
        row,
        'class_outlier',
        'low',
        `Nilai asli (${row.finalRaw}) terpaut ${Math.round(avgFinalRaw - row.finalRaw)} poin di bawah rata-rata kelas (${avgFinalRaw})`,
      );
    }
  }

  const belowKkmRaw = finalRawList.filter((v) => v < cls.kkm).length;
  const belowKkmAdj = finalAdjList.filter((v) => v < cls.kkm).length;

  const stats: ClassStats = {
    classId: cls.id,
    className: cls.name,
    gradeLevel: cls.grade_level,
    studentCount: rows.length,
    kkm: cls.kkm,
    filledCounts: {
      ns1: rows.filter((r) => r.cells.ns1.raw !== null).length,
      ns2: rows.filter((r) => r.cells.ns2.raw !== null).length,
      ns3: rows.filter((r) => r.cells.ns3.raw !== null).length,
      sas_akhir: rows.filter((r) => r.cells.sas_akhir.raw !== null).length,
    },
    avgFinalRaw,
    avgFinalAdj,
    medianRaw: calcMedian(finalRawList),
    medianAdj: calcMedian(finalAdjList),
    stdDevRaw: calcStdDev(finalRawList),
    stdDevAdj: calcStdDev(finalAdjList),
    passRateRaw:
      finalRawList.length > 0
        ? Math.round(((finalRawList.length - belowKkmRaw) / finalRawList.length) * 1000) / 10
        : null,
    passRateAdj:
      finalAdjList.length > 0
        ? Math.round(((finalAdjList.length - belowKkmAdj) / finalAdjList.length) * 1000) / 10
        : null,
    minFinalRaw: finalRawList.length > 0 ? Math.min(...finalRawList) : null,
    maxFinalRaw: finalRawList.length > 0 ? Math.max(...finalRawList) : null,
    minFinalAdj: finalAdjList.length > 0 ? Math.min(...finalAdjList) : null,
    maxFinalAdj: finalAdjList.length > 0 ? Math.max(...finalAdjList) : null,
    belowKkmRaw,
    belowKkmAdj,
    avgByComponent: {
      ns1: calcAvg(rows.map((r) => r.cells.ns1.raw).filter((v): v is number => v !== null)),
      ns2: calcAvg(rows.map((r) => r.cells.ns2.raw).filter((v): v is number => v !== null)),
      ns3: calcAvg(rows.map((r) => r.cells.ns3.raw).filter((v): v is number => v !== null)),
      pts: calcAvg(rows.map((r) => r.ptsRaw).filter((v): v is number => v !== null)),
      rerata: calcAvg(rows.map((r) => r.rerataRaw).filter((v): v is number => v !== null)),
      sas_akhir: calcAvg(
        rows.map((r) => r.cells.sas_akhir.raw).filter((v): v is number => v !== null),
      ),
    },
    distributionRaw: bucket(finalRawList),
    distributionAdj: bucket(finalAdjList),
    anomalyCount: anomalies.length,
  };

  return { nsConfig, rows, stats, anomalies };
}
