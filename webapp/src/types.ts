export type ScoreComponent =
  | 'ns1'
  | 'ns2'
  | 'ns3'
  | 'ns4'
  | 'ns5'
  | 'ns6'
  | 'ns7'
  | 'ns8'
  | 'ns9'
  | 'ns10'
  | 'sas_akhir';

export type AdjustmentTarget = ScoreComponent | 'final_score';

export type AnomalyType =
  | 'zero_score'
  | 'missing_ns1'
  | 'missing_sas'
  | 'only_one_exam'
  | 'extreme_gap'
  | 'below_kkm'
  | 'class_outlier';

export interface NsConfigItem {
  key: ScoreComponent;
  label: string;
  weight: number;
  active: boolean;
}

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

export interface ComputedCell {
  raw: number | null;
  adjusted: number | null;
  manualOverride: number | null;
  isAdjusted: boolean;
  isManualOverride: boolean;
  status: string;
}

export interface StudentAnomalyTag {
  type: AnomalyType;
  severity: 'high' | 'medium' | 'low';
  detail: string;
}

export interface ComputedStudentRow {
  studentId: number;
  noUrut: number;
  name: string;
  notes: string;
  cells: Record<ScoreComponent, ComputedCell>;
  bobotNsTotal: number;
  jumlahBobotNsRaw: number | null;
  jumlahBobotNsAdj: number | null;
  ptsRaw: number | null;
  ptsAdj: number | null;
  rerataRaw: number | null;
  rerataAdj: number | null;
  sasEffRaw: number | null;
  sasEffAdj: number | null;
  finalRaw: number | null;
  finalAdj: number | null;
  finalIsAdjusted: boolean;
  finalManualOverride: number | null;
  anomalies: StudentAnomalyTag[];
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

export interface StudentHighlight {
  classId: number;
  className: string;
  studentId: number;
  studentName: string;
  finalRaw: number | null;
  finalAdj: number | null;
}

export interface DashboardData {
  kpi: {
    totalClasses: number;
    totalStudents: number;
    avgFinalRaw: number | null;
    avgFinalAdj: number | null;
    medianRaw: number | null;
    medianAdj: number | null;
    stdDevRaw: number | null;
    stdDevAdj: number | null;
    passRateRaw: number | null;
    passRateAdj: number | null;
    belowKkmRaw: number;
    belowKkmAdj: number;
    totalEmptyNs1Ns3: number;
    totalAnomalies: number;
  };
  componentAverages: {
    ns1: number | null;
    ns2: number | null;
    ns3: number | null;
    pts: number | null;
    rerata: number | null;
    sas_akhir: number | null;
  };
  gradeComparison: Array<{
    gradeLevel: 'X' | 'XI';
    studentCount: number;
    avgRaw: number | null;
    avgAdj: number | null;
    belowKkmRaw: number;
    belowKkmAdj: number;
    passRateRaw: number | null;
    passRateAdj: number | null;
  }>;
  topStudents: StudentHighlight[];
  bottomStudents: StudentHighlight[];
  criticalAnomalies: AnomalyItem[];
  distributionRaw: { lt60: number; b60_74: number; b75_84: number; b85_100: number };
  distributionAdj: { lt60: number; b60_74: number; b75_84: number; b85_100: number };
  anomalyByType: Record<string, number>;
  classes: ClassStats[];
}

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

export interface ClassSheetResponse {
  classInfo: ClassRecord;
  nsConfig: NsConfigItem[];
  rows: ComputedStudentRow[];
  stats: ClassStats;
  anomalies: AnomalyItem[];
}

export type AdjustmentMode = 'none' | 'floor' | 'linear' | 'piecewise' | 'root' | 'boost';

export interface AdjustmentRule {
  id?: number;
  scope: string;
  target_component: AdjustmentTarget;
  mode: AdjustmentMode;
  min_target: number;
  mid_target?: number;
  max_target: number;
  boost_points?: number;
  source_min: number | null;
  source_max: number | null;
  apply_to_empty: number;
  never_decrease?: number;
  exclude_zero?: number;
  active: number;
}

export interface AdjustmentBuckets {
  lt60: number;
  b60_74: number;
  b75_79: number;
  b80_89: number;
  b90_100: number;
}

export interface AdjustmentPreviewResponse {
  summary: {
    totalStudents: number;
    changedCount: number;
    decreasedCount: number;
    zeroPreservedCount: number;
    belowKkmBefore: number;
    belowKkmAfter: number;
    passRateBefore: number | null;
    passRateAfter: number | null;
    avgBefore: number | null;
    avgAfter: number | null;
    medianBefore: number | null;
    medianAfter: number | null;
    minBefore: number | null;
    maxBefore: number | null;
    minAfter: number | null;
    maxAfter: number | null;
  };
  distributionBefore: AdjustmentBuckets;
  distributionAfter: AdjustmentBuckets;
  classSummaries: Array<{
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
  }>;
  rows: Array<{
    className: string;
    studentName: string;
    beforeVal: number | null;
    afterVal: number | null;
    finalBefore: number | null;
    finalAfter: number | null;
    delta: number | null;
  }>;
}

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

export interface EvaluatedRekapNoteRow {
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
  score: number;
  category: string;
  matchedStudentId: number | null;
  action: 'update' | 'create';
}

export interface RekapNotePreviewResponse {
  summary: {
    totalRows: number;
    matchedCount: number;
    unmatchedCount: number;
    greenCount: number;
    okeCount: number;
    zeroCount: number;
    avgScore: number;
    countsByCategory: Record<string, number>;
  };
  rows: EvaluatedRekapNoteRow[];
}
