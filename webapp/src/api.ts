import type {
  AdjustmentPreviewResponse,
  AdjustmentRule,
  AnomalyItem,
  ClassRecord,
  ClassSheetResponse,
  DashboardData,
  NsConfigItem,
  RekapNoteCriteria,
  RekapNotePreviewResponse,
  ScoreComponent,
} from './types';

async function jsonFetch<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init);
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error((body as { error?: string }).error || `HTTP ${res.status}`);
  }
  return res.json() as Promise<T>;
}

export interface BulkPayload {
  action: 'fill_component' | 'copy_component' | 'add_bonus' | 'clear_overrides';
  component?: ScoreComponent;
  fromComponent?: ScoreComponent;
  toComponent?: ScoreComponent;
  value?: number;
  delta?: number;
  onlyEmpty?: boolean;
}

export const api = {
  getDashboard: (gapThreshold = 30) =>
    jsonFetch<DashboardData>(`/api/dashboard?gapThreshold=${gapThreshold}`),

  getAnomalies: (params: { classId?: number | null; type?: string | null; gapThreshold?: number }) => {
    const q = new URLSearchParams();
    if (params.classId) q.set('classId', String(params.classId));
    if (params.type) q.set('type', params.type);
    if (params.gapThreshold) q.set('gapThreshold', String(params.gapThreshold));
    return jsonFetch<{ items: AnomalyItem[]; countsByType: Record<string, number>; total: number }>(
      `/api/anomalies?${q.toString()}`,
    );
  },

  getClasses: () => jsonFetch<ClassRecord[]>('/api/classes'),

  updateClass: (
    id: number,
    payload: Partial<ClassRecord> & { nsConfig?: NsConfigItem[]; applyToAllClasses?: boolean },
  ) =>
    jsonFetch<ClassRecord>(`/api/classes/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }),

  getClassSheet: (id: number, gapThreshold = 30) =>
    jsonFetch<ClassSheetResponse>(`/api/classes/${id}/sheet?gapThreshold=${gapThreshold}`),

  previewClassSheet: (id: number, candidateRule: Partial<AdjustmentRule>, gapThreshold = 30) =>
    jsonFetch<ClassSheetResponse>(`/api/classes/${id}/sheet-preview`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ candidateRule, gapThreshold }),
    }),

  bulkClass: (classId: number, payload: BulkPayload) =>
    jsonFetch<{ ok: boolean; affected: number }>(`/api/classes/${classId}/bulk`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }),

  bulkAll: (payload: BulkPayload) =>
    jsonFetch<{ ok: boolean; affected: number }>('/api/bulk', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }),

  patchScores: (
    updates: Array<{
      studentId: number;
      component?: ScoreComponent | 'final_score';
      rawScore?: number | null;
      manualOverride?: number | null;
      notes?: string;
    }>,
  ) =>
    jsonFetch<{ ok: boolean; count: number }>('/api/scores', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ updates }),
    }),

  addStudent: (classId: number, name: string, notes = '') =>
    jsonFetch(`/api/classes/${classId}/students`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, notes }),
    }),

  deleteStudent: (studentId: number) =>
    jsonFetch(`/api/students/${studentId}`, { method: 'DELETE' }),

  getAdjustments: () => jsonFetch<AdjustmentRule[]>('/api/adjustments'),

  saveAdjustment: (rule: Partial<AdjustmentRule>) =>
    jsonFetch<AdjustmentRule>('/api/adjustments', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(rule),
    }),

  deleteAdjustment: (id: number) =>
    jsonFetch(`/api/adjustments/${id}`, { method: 'DELETE' }),

  deleteAllAdjustments: () =>
    jsonFetch('/api/adjustments', { method: 'DELETE' }),

  previewAdjustment: (rule: Partial<AdjustmentRule>) =>
    jsonFetch<AdjustmentPreviewResponse>('/api/adjustments/preview', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(rule),
    }),

  importWorkspace: () =>
    jsonFetch<{ ok: boolean; classesImported: number; studentsImported: number; scoresImported: number }>(
      '/api/import/workspace',
      { method: 'POST' },
    ),

  getRekapCriteria: () => jsonFetch<RekapNoteCriteria>('/api/rekap-note/criteria'),

  previewRekapNote: (criteria: Partial<RekapNoteCriteria>) =>
    jsonFetch<RekapNotePreviewResponse>('/api/rekap-note/preview', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(criteria),
    }),

  applyRekapNote: (criteria: Partial<RekapNoteCriteria>) =>
    jsonFetch<{
      ok: boolean;
      updatedInDb: number;
      createdInDb: number;
      updatedCells: number;
      addedStudentsInExcel: number;
      summary: RekapNotePreviewResponse['summary'];
    }>('/api/rekap-note/apply', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(criteria),
    }),

  uploadExportFile: async (
    file: File,
    classId: number,
    component: ScoreComponent,
    dryRun: boolean,
  ) => {
    const fd = new FormData();
    fd.append('file', file);
    fd.append('classId', String(classId));
    fd.append('component', component);
    fd.append('dryRun', String(dryRun));
    const res = await fetch('/api/import/upload', { method: 'POST', body: fd });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
    return data as {
      ok: boolean;
      updatedCount: number;
      createdCount: number;
      preview: Array<{
        name: string;
        score: number | null;
        status: string;
        matchedStudentId: number | null;
        matchedStudentName: string | null;
        action: 'update' | 'create' | 'skip';
      }>;
    };
  },
};

export const ANOMALY_LABELS: Record<string, { label: string; color: string }> = {
  zero_score: { label: 'Nilai 0', color: 'bg-red-100 text-red-800 border-red-200' },
  only_one_exam: { label: 'Hanya 1 Ujian', color: 'bg-amber-100 text-amber-800 border-amber-200' },
  missing_sas: { label: 'N SAS/SAT Kosong', color: 'bg-rose-100 text-rose-800 border-rose-200' },
  missing_ns1: { label: 'Pra-ASAS Kosong', color: 'bg-yellow-100 text-yellow-800 border-yellow-200' },
  extreme_gap: { label: 'Selisih Ekstrem', color: 'bg-purple-100 text-purple-800 border-purple-200' },
  below_kkm: { label: 'Di Bawah KKM', color: 'bg-orange-100 text-orange-800 border-orange-200' },
  class_outlier: { label: 'Jauh di Bawah Rata2', color: 'bg-slate-100 text-slate-700 border-slate-300' },
};
