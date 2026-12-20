import { useEffect, useRef, useState } from 'react';
import { Sliders, Trash2, Check, ShieldCheck, X } from 'lucide-react';
import { api } from '../api';
import type {
  AdjustmentMode,
  AdjustmentPreviewResponse,
  AdjustmentRule,
  AdjustmentTarget,
  ClassRecord,
  ClassSheetResponse,
} from '../types';

interface Props {
  classes: ClassRecord[];
  initialScope?: string;
  onChanged?: () => void;
}

const TARGET_OPTIONS: Array<{ value: AdjustmentTarget; label: string }> = [
  { value: 'final_score', label: 'Nilai Akhir (Rapor)' },
  { value: 'ns1', label: 'NS1 (Pra-ASAS)' },
  { value: 'ns2', label: 'NS2 (Catatan)' },
  { value: 'sas_akhir', label: 'N SAS/SAT (SAS)' },
  { value: 'ns3', label: 'NS3' },
];

const MODE_LABELS: Record<AdjustmentMode, { short: string; desc: string }> = {
  piecewise: {
    short: 'Anti-Numpuk KKM',
    desc: 'Rekomendasi: Nilai < KKM disebar proporsional ke [Min..Tengah] agar tidak numpuk di 75, sedangkan nilai ≥ KKM disebar ke [Tengah+1..Max]. Ranking siswa 100% terjaga.',
  },
  linear: {
    short: 'Meratakan Kelas',
    desc: 'Memetakan rentang nilai terendah–tertinggi tiap kelas ke [Min..Max] secara seragam, sehingga rata-rata antar kelas menjadi seimbang.',
  },
  root: {
    short: 'Kurva Akar (10√x)',
    desc: 'Rumus kurva halus (10 × √nilai): mendongkrak nilai bawah cukup besar dan nilai atas sedikit secara alami (mis. 49→70, 64→80, 81→90).',
  },
  boost: {
    short: 'Naikkan +Poin',
    desc: 'Menambah +N poin secara merata ke seluruh siswa tanpa merusak data nilai asli.',
  },
  floor: {
    short: 'Floor KKM',
    desc: 'Semua nilai di bawah batas minimal dinaikkan pas ke angka minimal (nilai ≥ batas minimal tetap).',
  },
  none: {
    short: 'Reset / Asli',
    desc: 'Menonaktifkan katrol pada cakupan dan komponen ini (kembali ke nilai asli).',
  },
};

export function AdjustmentsPage({ classes, initialScope, onChanged }: Props) {
  const [rules, setRules] = useState<AdjustmentRule[]>([]);
  const [scope, setScope] = useState<string>(initialScope ?? 'global');
  const [target, setTarget] = useState<AdjustmentTarget>('final_score');
  const [mode, setMode] = useState<AdjustmentMode>('piecewise');

  const [minTarget, setMinTarget] = useState<number>(75);
  const [midTarget, setMidTarget] = useState<number>(82);
  const [maxTarget, setMaxTarget] = useState<number>(95);
  const [boostPoints, setBoostPoints] = useState<number>(10);
  const [sourceMin, setSourceMin] = useState<string>('');
  const [sourceMax, setSourceMax] = useState<string>('');

  // No-Mistake safety guards
  const [neverDecrease, setNeverDecrease] = useState<boolean>(true);
  const [excludeZero, setExcludeZero] = useState<boolean>(true);
  const [applyToEmpty, setApplyToEmpty] = useState<boolean>(false);

  const [preview, setPreview] = useState<AdjustmentPreviewResponse | null>(null);
  const [liveSheet, setLiveSheet] = useState<ClassSheetResponse | null>(null);
  const [liveSheetClassId, setLiveSheetClassId] = useState<number>(classes[0]?.id ?? 1);
  const [previewTab, setPreviewTab] = useState<'orek' | 'classes' | 'students'>('orek');
  const [previewClassFilter, setPreviewClassFilter] = useState<string>('');
  const [onlyChanged, setOnlyChanged] = useState<boolean>(false);

  const [saving, setSaving] = useState(false);
  const [savedToast, setSavedToast] = useState('');
  const [validationErr, setValidationErr] = useState('');
  const [editingOverride, setEditingOverride] = useState<{
    studentId: number;
    value: string;
  } | null>(null);
  const overrideCommittingRef = useRef(false);
  const [overrideErr, setOverrideErr] = useState('');

  useEffect(() => {
    if (initialScope) {
      setScope(initialScope);
      if (initialScope !== 'global') {
        setLiveSheetClassId(Number(initialScope));
      }
    }
  }, [initialScope]);

  useEffect(() => {
    if (classes.length > 0 && !classes.some((c) => c.id === liveSheetClassId)) {
      setLiveSheetClassId(classes[0].id);
    }
  }, [classes, liveSheetClassId]);

  useEffect(() => {
    if (scope !== 'global') {
      setLiveSheetClassId(Number(scope));
    }
  }, [scope]);

  const loadRules = () => api.getAdjustments().then(setRules);

  useEffect(() => {
    loadRules();
  }, []);

  // Load saved rule parameters when switching scope or target if an active rule exists
  useEffect(() => {
    const match = rules.find((r) => r.scope === scope && r.target_component === target);
    if (match) {
      setMode(match.mode);
      setMinTarget(match.min_target);
      setMidTarget(match.mid_target ?? 82);
      setMaxTarget(match.max_target);
      setBoostPoints(match.boost_points ?? 10);
      setSourceMin(match.source_min !== null ? String(match.source_min) : '');
      setSourceMax(match.source_max !== null ? String(match.source_max) : '');
      setNeverDecrease((match.never_decrease ?? 1) === 1);
      setExcludeZero((match.exclude_zero ?? 1) === 1);
      setApplyToEmpty(match.apply_to_empty === 1);
    }
  }, [scope, target, rules.length]);

  const validateInputs = (): string | null => {
    if (minTarget < 0 || minTarget > 100 || maxTarget < 0 || maxTarget > 100) {
      return 'Target nilai harus berada di antara 0 – 100.';
    }
    if ((mode === 'linear' || mode === 'piecewise') && minTarget > maxTarget) {
      return 'Target Min tidak boleh lebih besar dari Target Max.';
    }
    if (mode === 'piecewise' && (midTarget < minTarget || midTarget > maxTarget)) {
      return `Batas Tengah (${midTarget}) harus berada di antara Min (${minTarget}) dan Max (${maxTarget}).`;
    }
    return null;
  };

  const buildCandidatePayload = (): Partial<AdjustmentRule> => ({
    scope,
    target_component: target,
    mode,
    min_target: minTarget,
    mid_target: midTarget,
    max_target: maxTarget,
    boost_points: boostPoints,
    source_min: sourceMin === '' ? null : Number(sourceMin),
    source_max: sourceMax === '' ? null : Number(sourceMax),
    never_decrease: neverDecrease ? 1 : 0,
    exclude_zero: excludeZero ? 1 : 0,
    apply_to_empty: applyToEmpty ? 1 : 0,
  });

  const runPreview = async () => {
    const err = validateInputs();
    if (err) {
      setValidationErr(err);
      return;
    }
    setValidationErr('');
    const candidate = buildCandidatePayload();
    const targetCid = scope !== 'global' ? Number(scope) : liveSheetClassId;
    const [res, sheetRes] = await Promise.all([
      api.previewAdjustment(candidate),
      targetCid ? api.previewClassSheet(targetCid, candidate) : Promise.resolve(null),
    ]);
    setPreview(res);
    if (sheetRes) setLiveSheet(sheetRes);
  };

  useEffect(() => {
    runPreview();
  }, [
    scope,
    target,
    mode,
    minTarget,
    midTarget,
    maxTarget,
    boostPoints,
    sourceMin,
    sourceMax,
    neverDecrease,
    excludeZero,
    applyToEmpty,
    liveSheetClassId,
  ]);

  const handleSaveRule = async () => {
    const err = validateInputs();
    if (err) {
      setValidationErr(err);
      return;
    }
    setSaving(true);
    try {
      await api.saveAdjustment({
        scope,
        target_component: target,
        mode,
        min_target: minTarget,
        mid_target: midTarget,
        max_target: maxTarget,
        boost_points: boostPoints,
        source_min: sourceMin === '' ? null : Number(sourceMin),
        source_max: sourceMax === '' ? null : Number(sourceMax),
        never_decrease: neverDecrease ? 1 : 0,
        exclude_zero: excludeZero ? 1 : 0,
        apply_to_empty: applyToEmpty ? 1 : 0,
        active: mode === 'none' ? 0 : 1,
      });
      await loadRules();
      await runPreview();
      onChanged?.();
      setSavedToast('Aturan katrol tersimpan! Nilai asli tetap utuh.');
      setTimeout(() => setSavedToast(''), 2500);
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteRule = async (id: number) => {
    await api.deleteAdjustment(id);
    await loadRules();
    await runPreview();
    onChanged?.();
  };

  const handleResetAllRules = async () => {
    if (!confirm('Hapus semua aturan pengkatrolan dan kembalikan tampilan ke nilai asli?')) return;
    await api.deleteAllAdjustments();
    await loadRules();
    await runPreview();
    onChanged?.();
  };

  const commitFinalOverride = async (nextAction?: 'down' | 'up') => {
    if (overrideCommittingRef.current || !editingOverride) return;
    const { studentId, value } = editingOverride;
    const trimmed = value.trim();
    let parsed: number | null = null;
    if (trimmed !== '') {
      const n = Number(trimmed);
      if (!Number.isFinite(n) || n < 0 || n > 100) {
        setOverrideErr(`Override tidak valid (${trimmed}). Masukkan angka 0 – 100.`);
        setTimeout(() => setOverrideErr(''), 3000);
        return;
      }
      parsed = Math.round(n * 100) / 100;
    }

    overrideCommittingRef.current = true;
    setOverrideErr('');

    let nextEdit: { studentId: number; value: string } | null = null;
    if (nextAction && liveSheet) {
      const idx = liveSheet.rows.findIndex((r) => r.studentId === studentId);
      const targetIdx = nextAction === 'down' ? idx + 1 : idx - 1;
      if (idx >= 0 && targetIdx >= 0 && targetIdx < liveSheet.rows.length) {
        const nextRow = liveSheet.rows[targetIdx];
        nextEdit = {
          studentId: nextRow.studentId,
          value:
            nextRow.finalManualOverride !== null ? String(nextRow.finalManualOverride) : '',
        };
      }
    }

    setEditingOverride(nextEdit);
    setTimeout(() => {
      overrideCommittingRef.current = false;
    }, 0);

    try {
      await api.patchScores([{ studentId, component: 'final_score', manualOverride: parsed }]);
      await runPreview();
      onChanged?.();
    } catch (err) {
      setOverrideErr((err as Error).message);
    }
  };

  const clearSingleOverride = async (studentId: number) => {
    setOverrideErr('');
    await api.patchScores([{ studentId, component: 'final_score', manualOverride: null }]);
    await runPreview();
    onChanged?.();
  };

  const clearClassFinalOverrides = async () => {
    if (!liveSheet) return;
    const overridden = liveSheet.rows.filter((r) => r.finalManualOverride !== null);
    if (overridden.length === 0) return;
    if (!confirm(`Hapus ${overridden.length} override manual Nilai Akhir di kelas ${liveSheet.classInfo.name}?`)) {
      return;
    }
    await api.patchScores(
      overridden.map((r) => ({
        studentId: r.studentId,
        component: 'final_score' as const,
        manualOverride: null,
      })),
    );
    await runPreview();
    onChanged?.();
  };

  const scopeLabel = (sc: string) => {
    if (sc === 'global') return 'Semua 14 Kelas';
    return classes.find((c) => String(c.id) === sc)?.name ?? `Kelas #${sc}`;
  };

  const ruleSummaryText = (r: AdjustmentRule) => {
    if (r.mode === 'floor') return `Floor min ${r.min_target}`;
    if (r.mode === 'linear') return `Merata ${r.min_target}–${r.max_target}`;
    if (r.mode === 'piecewise')
      return `Anti-Numpuk ${r.min_target}..${r.mid_target ?? 82}..${r.max_target}`;
    if (r.mode === 'root') return `Kurva Akar (min ${r.min_target}, max ${r.max_target})`;
    if (r.mode === 'boost') return `+${r.boost_points ?? 10} poin (maks ${r.max_target})`;
    return 'Nonaktif';
  };

  const filteredStudentRows = (preview?.rows ?? []).filter((r) => {
    if (previewClassFilter && r.className !== previewClassFilter) return false;
    if (onlyChanged && (r.delta === null || r.delta === 0)) return false;
    return true;
  });

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-lg font-semibold text-slate-900">
          Pengkatrolan, Kenaikan & Pemerataan Nilai (Non-Destruktif)
        </h1>
        <p className="text-xs text-slate-500">
          Dilengkapi pengaman anti-salah: nilai asli tidak pernah terhapus, siswa nilai 0 terlindungi,
          dan tidak ada siswa yang nilainya turun.
        </p>
      </div>

      <div className="grid gap-4 lg:grid-cols-5">
        {/* Left: Form Konfigurasi */}
        <div className="space-y-3 rounded-lg border border-slate-200 bg-white p-4 text-xs lg:col-span-2">
          <div className="flex flex-wrap items-center justify-between gap-1.5">
            <div className="flex items-center gap-1.5 font-semibold text-slate-800">
              <Sliders className="h-4 w-4" />
              <span>Pengaturan Katrol</span>
            </div>
            <div className="flex flex-wrap gap-1">
              <button
                onClick={() => {
                  setMode('piecewise');
                  setMinTarget(75);
                  setMidTarget(82);
                  setMaxTarget(95);
                }}
                className="rounded border border-blue-200 bg-blue-50 px-2 py-0.5 text-[10px] font-medium text-blue-800 hover:bg-blue-100"
              >
                Rapi 75–82–95
              </button>
              <button
                onClick={() => {
                  setMode('linear');
                  setMinTarget(76);
                  setMaxTarget(95);
                }}
                className="rounded border border-slate-200 bg-slate-50 px-2 py-0.5 text-[10px] hover:bg-slate-100"
              >
                Rata 76–95
              </button>
              <button
                onClick={() => {
                  setMode('root');
                  setMinTarget(75);
                  setMaxTarget(98);
                }}
                className="rounded border border-slate-200 bg-slate-50 px-2 py-0.5 text-[10px] hover:bg-slate-100"
              >
                Akar + KKM 75
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <label className="block">
              <span className="text-slate-600">Cakupan Kelas</span>
              <select
                value={scope}
                onChange={(e) => setScope(e.target.value)}
                className="mt-1 w-full rounded border border-slate-300 bg-white px-2 py-1.5 font-medium"
              >
                <option value="global">Semua 14 Kelas (Global)</option>
                {classes.map((c) => (
                  <option key={c.id} value={String(c.id)}>
                    Hanya Kelas {c.name}
                  </option>
                ))}
              </select>
            </label>

            <label className="block">
              <span className="text-slate-600">Komponen Nilai</span>
              <select
                value={target}
                onChange={(e) => setTarget(e.target.value as AdjustmentTarget)}
                className="mt-1 w-full rounded border border-slate-300 bg-white px-2 py-1.5 font-medium"
              >
                {TARGET_OPTIONS.map((t) => (
                  <option key={t.value} value={t.value}>
                    {t.label}
                  </option>
                ))}
              </select>
            </label>
          </div>

          {/* Mode Selector */}
          <div>
            <span className="text-slate-600">Pilih Metode Pengkatrolan</span>
            <div className="mt-1 grid grid-cols-3 gap-1 rounded-md border border-slate-200 bg-slate-50 p-1">
              {(['piecewise', 'linear', 'root', 'boost', 'floor', 'none'] as AdjustmentMode[]).map(
                (m) => (
                  <button
                    key={m}
                    onClick={() => setMode(m)}
                    className={`rounded px-2 py-1.5 text-[11px] font-medium transition ${
                      mode === m ? 'bg-slate-900 text-white' : 'text-slate-700 hover:bg-white'
                    }`}
                  >
                    {MODE_LABELS[m].short}
                  </button>
                ),
              )}
            </div>
            <p className="mt-1.5 rounded bg-slate-50 p-2 text-[11px] leading-relaxed text-slate-600">
              {MODE_LABELS[mode].desc}
            </p>
          </div>

          {/* Dynamic Parameters per Mode */}
          {mode === 'piecewise' && (
            <div className="grid grid-cols-3 gap-2">
              <label className="block">
                <span className="text-slate-600">Min (Bawah)</span>
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={minTarget}
                  onChange={(e) => setMinTarget(Number(e.target.value))}
                  className="mt-1 w-full rounded border border-slate-300 px-2 py-1.5 font-semibold"
                />
              </label>
              <label className="block">
                <span className="text-blue-700 font-medium">Batas Tengah</span>
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={midTarget}
                  onChange={(e) => setMidTarget(Number(e.target.value))}
                  className="mt-1 w-full rounded border border-blue-400 bg-blue-50/40 px-2 py-1.5 font-semibold text-blue-900"
                />
              </label>
              <label className="block">
                <span className="text-slate-600">Max (Atas)</span>
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={maxTarget}
                  onChange={(e) => setMaxTarget(Number(e.target.value))}
                  className="mt-1 w-full rounded border border-slate-300 px-2 py-1.5 font-semibold"
                />
              </label>
            </div>
          )}

          {mode === 'linear' && (
            <div className="space-y-2">
              <div className="grid grid-cols-2 gap-2.5">
                <label className="block">
                  <span className="text-slate-600">Target Min</span>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    value={minTarget}
                    onChange={(e) => setMinTarget(Number(e.target.value))}
                    className="mt-1 w-full rounded border border-slate-300 px-2 py-1.5 font-semibold"
                  />
                </label>
                <label className="block">
                  <span className="text-slate-600">Target Max</span>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    value={maxTarget}
                    onChange={(e) => setMaxTarget(Number(e.target.value))}
                    className="mt-1 w-full rounded border border-slate-300 px-2 py-1.5 font-semibold"
                  />
                </label>
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <label className="block">
                  <span className="text-slate-600">Asal Min (opsional)</span>
                  <input
                    type="number"
                    placeholder="Auto per kelas"
                    value={sourceMin}
                    onChange={(e) => setSourceMin(e.target.value)}
                    className="mt-1 w-full rounded border border-slate-300 px-2 py-1.5"
                  />
                </label>
                <label className="block">
                  <span className="text-slate-600">Asal Max (opsional)</span>
                  <input
                    type="number"
                    placeholder="Auto per kelas"
                    value={sourceMax}
                    onChange={(e) => setSourceMax(e.target.value)}
                    className="mt-1 w-full rounded border border-slate-300 px-2 py-1.5"
                  />
                </label>
              </div>
            </div>
          )}

          {mode === 'root' && (
            <div className="grid grid-cols-2 gap-2.5">
              <label className="block">
                <span className="text-slate-600">Jaminan Minimal (0 = murni akar)</span>
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={minTarget}
                  onChange={(e) => setMinTarget(Number(e.target.value))}
                  className="mt-1 w-full rounded border border-slate-300 px-2 py-1.5 font-semibold"
                />
              </label>
              <label className="block">
                <span className="text-slate-600">Batas Maksimal</span>
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={maxTarget}
                  onChange={(e) => setMaxTarget(Number(e.target.value))}
                  className="mt-1 w-full rounded border border-slate-300 px-2 py-1.5 font-semibold"
                />
              </label>
            </div>
          )}

          {mode === 'boost' && (
            <div className="grid grid-cols-3 gap-2">
              <label className="block">
                <span className="text-emerald-700 font-medium">Tambah (+Poin)</span>
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={boostPoints}
                  onChange={(e) => setBoostPoints(Number(e.target.value))}
                  className="mt-1 w-full rounded border border-emerald-400 bg-emerald-50/50 px-2 py-1.5 font-bold text-emerald-900"
                />
              </label>
              <label className="block">
                <span className="text-slate-600">Min (0 = tanpa floor)</span>
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={minTarget}
                  onChange={(e) => setMinTarget(Number(e.target.value))}
                  className="mt-1 w-full rounded border border-slate-300 px-2 py-1.5 font-semibold"
                />
              </label>
              <label className="block">
                <span className="text-slate-600">Maksimal</span>
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={maxTarget}
                  onChange={(e) => setMaxTarget(Number(e.target.value))}
                  className="mt-1 w-full rounded border border-slate-300 px-2 py-1.5 font-semibold"
                />
              </label>
            </div>
          )}

          {mode === 'floor' && (
            <label className="block">
              <span className="text-slate-600">Nilai Terendah (Floor / KKM)</span>
              <input
                type="number"
                min={0}
                max={100}
                value={minTarget}
                onChange={(e) => setMinTarget(Number(e.target.value))}
                className="mt-1 w-full rounded border border-slate-300 px-2.5 py-1.5 font-semibold"
              />
            </label>
          )}

          {/* No-Mistake Safety Locks */}
          {mode !== 'none' && (
            <div className="space-y-1.5 rounded-md border border-emerald-200 bg-emerald-50/40 p-2.5">
              <div className="flex items-center gap-1.5 font-semibold text-emerald-900">
                <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
                <span>Pengaman Anti-Salah (Direkomendasikan Aktif)</span>
              </div>
              <label className="flex items-center gap-2 text-slate-700">
                <input
                  type="checkbox"
                  checked={neverDecrease}
                  onChange={(e) => setNeverDecrease(e.target.checked)}
                />
                <span>Jangan pernah menurunkan nilai asli siswa</span>
              </label>
              <label className="flex items-center gap-2 text-slate-700">
                <input
                  type="checkbox"
                  checked={excludeZero}
                  onChange={(e) => setExcludeZero(e.target.checked)}
                />
                <span>Jangan katrol nilai 0 (belum kumpul/ujian tetap 0)</span>
              </label>
              <label className="flex items-center gap-2 text-slate-700">
                <input
                  type="checkbox"
                  checked={!applyToEmpty}
                  onChange={(e) => setApplyToEmpty(!e.target.checked)}
                />
                <span>Abaikan sel kosong (—)</span>
              </label>
            </div>
          )}

          {validationErr && (
            <div className="rounded border border-red-200 bg-red-50 p-2 font-medium text-red-700">
              {validationErr}
            </div>
          )}

          <button
            onClick={handleSaveRule}
            disabled={saving || Boolean(validationErr)}
            className="flex w-full items-center justify-center gap-1.5 rounded-md bg-blue-600 px-4 py-2 font-medium text-white hover:bg-blue-700 disabled:opacity-50"
          >
            <Check className="h-4 w-4" />
            {saving ? 'Menyimpan...' : 'Terapkan & Simpan Aturan'}
          </button>
          {savedToast && (
            <div className="text-center font-medium text-emerald-600">{savedToast}</div>
          )}

          {/* Active Rules List */}
          <div className="border-t border-slate-200 pt-3">
            <div className="mb-2 flex items-center justify-between">
              <span className="font-semibold text-slate-700">
                Aturan Aktif Tersimpan ({rules.length})
              </span>
              {rules.length > 0 && (
                <button
                  onClick={handleResetAllRules}
                  className="text-[11px] font-medium text-red-600 hover:underline"
                >
                  Reset Semua
                </button>
              )}
            </div>
            {rules.length === 0 ? (
              <div className="text-slate-400">Belum ada aturan katrol aktif.</div>
            ) : (
              <div className="space-y-1.5">
                {rules.map((r) => (
                  <div
                    key={r.id}
                    onClick={() => {
                      setScope(r.scope);
                      setTarget(r.target_component);
                    }}
                    className="flex cursor-pointer items-center justify-between rounded border border-slate-200 bg-slate-50 px-2.5 py-1.5 hover:bg-slate-100"
                  >
                    <div>
                      <span className="font-semibold text-slate-800">{scopeLabel(r.scope)}</span> ·{' '}
                      <span className="uppercase text-slate-600">{r.target_component}</span>
                      <div className="text-[11px] text-blue-700 font-medium">
                        {ruleSummaryText(r)}
                      </div>
                    </div>
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        if (r.id) handleDeleteRule(r.id);
                      }}
                      className="text-slate-400 hover:text-red-600"
                      title="Hapus aturan"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Right: Live Preview & Class Parity */}
        <div className="space-y-3 rounded-lg border border-slate-200 bg-white p-4 lg:col-span-3">
          {preview && (
            <>
              {/* Summary Strip */}
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 text-xs">
                <div className="rounded border border-slate-200 bg-slate-50 p-2.5">
                  <div className="text-[11px] text-slate-500">Rata-Rata</div>
                  <div className="mt-0.5 text-sm font-bold text-slate-900">
                    {preview.summary.avgBefore ?? '-'} →{' '}
                    <span className="text-blue-700">{preview.summary.avgAfter ?? '-'}</span>
                  </div>
                  <div className="text-[10px] text-slate-500">
                    Median: {preview.summary.medianBefore ?? '-'} →{' '}
                    {preview.summary.medianAfter ?? '-'}
                  </div>
                </div>

                <div className="rounded border border-slate-200 bg-slate-50 p-2.5">
                  <div className="text-[11px] text-slate-500">Ketuntasan (≥ 75)</div>
                  <div className="mt-0.5 text-sm font-bold text-emerald-700">
                    {preview.summary.passRateBefore ?? 0}% → {preview.summary.passRateAfter ?? 0}%
                  </div>
                  <div className="text-[10px] text-slate-500">
                    &lt;KKM: {preview.summary.belowKkmBefore} → {preview.summary.belowKkmAfter}{' '}
                    siswa
                  </div>
                </div>

                <div className="rounded border border-slate-200 bg-slate-50 p-2.5">
                  <div className="text-[11px] text-slate-500">Siswa Terkatrol</div>
                  <div className="mt-0.5 text-sm font-bold text-blue-700">
                    {preview.summary.changedCount} / {preview.summary.totalStudents}
                  </div>
                  <div className="text-[10px] text-slate-500">
                    Nilai 0 terjaga: {preview.summary.zeroPreservedCount}
                  </div>
                </div>

                <div className="rounded border border-slate-200 bg-slate-50 p-2.5">
                  <div className="text-[11px] text-slate-500">Cek Keamanan</div>
                  <div
                    className={`mt-0.5 text-sm font-bold ${
                      preview.summary.decreasedCount === 0 ? 'text-emerald-700' : 'text-red-600'
                    }`}
                  >
                    {preview.summary.decreasedCount === 0
                      ? '0 Siswa Turun'
                      : `${preview.summary.decreasedCount} Turun!`}
                  </div>
                  <div className="text-[10px] text-slate-500">
                    Maks: {preview.summary.maxAfter ?? '-'} (≤ 100)
                  </div>
                </div>
              </div>

              {/* Distribution Comparison Bar */}
              <div className="rounded border border-slate-200 p-2.5 text-xs">
                <div className="mb-1.5 font-semibold text-slate-700">
                  Sebaran Rentang Nilai (Asli → Setelah Katrol)
                </div>
                <div className="grid grid-cols-5 gap-1.5 text-center">
                  {(
                    [
                      ['< 60', preview.distributionBefore.lt60, preview.distributionAfter.lt60],
                      [
                        '60–74',
                        preview.distributionBefore.b60_74,
                        preview.distributionAfter.b60_74,
                      ],
                      [
                        '75–79',
                        preview.distributionBefore.b75_79,
                        preview.distributionAfter.b75_79,
                      ],
                      [
                        '80–89',
                        preview.distributionBefore.b80_89,
                        preview.distributionAfter.b80_89,
                      ],
                      [
                        '90–100',
                        preview.distributionBefore.b90_100,
                        preview.distributionAfter.b90_100,
                      ],
                    ] as const
                  ).map(([lbl, bef, aft]) => (
                    <div key={lbl} className="rounded bg-slate-50 p-1.5">
                      <div className="text-[10px] font-medium text-slate-500">{lbl}</div>
                      <div className="mt-0.5 font-semibold text-slate-800">
                        <span className="text-slate-400">{bef}</span> →{' '}
                        <span className="text-blue-700">{aft}</span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Sub-tabs: Orek-Orekan Live vs Pemerataan Kelas vs Detail Siswa */}
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-2">
                <div className="inline-flex rounded-md border border-slate-200 p-0.5 text-xs">
                  <button
                    onClick={() => setPreviewTab('orek')}
                    className={`rounded px-2.5 py-1 font-medium ${
                      previewTab === 'orek' ? 'bg-blue-600 text-white' : 'text-slate-600'
                    }`}
                  >
                    Orek-Orekan Live ({liveSheet?.classInfo.name ?? '...'})
                  </button>
                  <button
                    onClick={() => setPreviewTab('classes')}
                    className={`rounded px-2.5 py-1 font-medium ${
                      previewTab === 'classes' ? 'bg-slate-900 text-white' : 'text-slate-600'
                    }`}
                  >
                    Pemerataan Kelas ({preview.classSummaries.length})
                  </button>
                  <button
                    onClick={() => setPreviewTab('students')}
                    className={`rounded px-2.5 py-1 font-medium ${
                      previewTab === 'students' ? 'bg-slate-900 text-white' : 'text-slate-600'
                    }`}
                  >
                    Selisih Siswa ({filteredStudentRows.length})
                  </button>
                </div>

                {previewTab === 'orek' && scope === 'global' && (
                  <div className="flex items-center gap-1.5 text-xs">
                    <span className="text-slate-500">Lihat Kelas:</span>
                    <select
                      value={liveSheetClassId}
                      onChange={(e) => setLiveSheetClassId(Number(e.target.value))}
                      className="rounded border border-slate-300 bg-white px-2 py-1 font-semibold text-slate-800"
                    >
                      {classes.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                {previewTab === 'students' && (
                  <div className="flex items-center gap-2 text-xs">
                    <select
                      value={previewClassFilter}
                      onChange={(e) => setPreviewClassFilter(e.target.value)}
                      className="rounded border border-slate-200 px-2 py-1"
                    >
                      <option value="">Semua Kelas</option>
                      {classes.map((c) => (
                        <option key={c.id} value={c.name}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                    <label className="flex items-center gap-1 text-slate-600">
                      <input
                        type="checkbox"
                        checked={onlyChanged}
                        onChange={(e) => setOnlyChanged(e.target.checked)}
                      />
                      Hanya berubah
                    </label>
                  </div>
                )}
              </div>

              {previewTab === 'orek' ? (
                <div className="space-y-2">
                  {scope === 'global' && (
                    <div className="flex flex-wrap gap-1">
                      {classes.map((c) => (
                        <button
                          key={c.id}
                          onClick={() => setLiveSheetClassId(c.id)}
                          className={`rounded px-2 py-0.5 text-[11px] font-medium transition ${
                            c.id === liveSheetClassId
                              ? 'bg-slate-900 text-white'
                              : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                          }`}
                        >
                          {c.name}
                        </button>
                      ))}
                    </div>
                  )}

                  {liveSheet && (
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded border border-blue-200 bg-blue-50/50 px-3 py-1.5 text-xs">
                      <span>
                        Live Orek-Orekan <strong>{liveSheet.classInfo.name}</strong> (biru = katrol,{' '}
                        <span className="font-semibold text-purple-700">ungu</span> = override
                        manual)
                      </span>
                      <div className="flex flex-wrap items-center gap-3">
                        {liveSheet.rows.some((r) => r.finalManualOverride !== null) && (
                          <button
                            onClick={clearClassFinalOverrides}
                            className="rounded border border-purple-200 bg-purple-50 px-2 py-0.5 text-[11px] font-medium text-purple-800 hover:bg-purple-100"
                          >
                            Reset Override (
                            {liveSheet.rows.filter((r) => r.finalManualOverride !== null).length})
                          </button>
                        )}
                        <span>
                          Rata-rata:{' '}
                          <span className="text-slate-500">
                            {liveSheet.stats.avgFinalRaw ?? '-'}
                          </span>{' '}
                          →{' '}
                          <strong className="text-blue-700">
                            {liveSheet.stats.avgFinalAdj ?? '-'}
                          </strong>{' '}
                          · Tuntas:{' '}
                          <strong className="text-emerald-700">
                            {liveSheet.stats.passRateAdj ?? 0}%
                          </strong>
                        </span>
                      </div>
                    </div>
                  )}

                  {overrideErr && (
                    <div className="rounded border border-red-200 bg-red-50 px-3 py-1.5 text-xs font-medium text-red-700">
                      {overrideErr}
                    </div>
                  )}

                  <div className="max-h-[390px] overflow-auto rounded border border-slate-200">
                    <table className="w-full border-collapse text-left text-xs">
                      <thead className="sticky top-0 bg-slate-100 text-slate-700">
                        <tr>
                          <th className="border-b border-slate-200 px-2 py-2 text-center">No</th>
                          <th className="border-b border-slate-200 px-2.5 py-2">Nama Murid</th>
                          <th className="border-b border-slate-200 px-2 py-2 text-center">
                            NS1 (Pra)
                          </th>
                          <th className="border-b border-slate-200 px-2 py-2 text-center">
                            NS2 (Cat)
                          </th>
                          <th className="border-b border-slate-200 px-2 py-2 text-center">NS3</th>
                          <th className="border-b border-slate-200 px-2 py-2 text-center">
                            Rerata NS
                          </th>
                          <th className="border-b border-slate-200 px-2 py-2 text-center">
                            N SAS/SAT
                          </th>
                          <th className="border-b border-slate-200 bg-slate-200/70 px-2.5 py-2 text-center">
                            Nilai Akhir
                          </th>
                          <th
                            className="w-24 border-b border-slate-200 bg-purple-50/80 px-2 py-2 text-center text-purple-900"
                            title="Klik sel untuk ubah Nilai Akhir manual jika katrol sistem terlalu tinggi"
                          >
                            Override
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {(liveSheet?.rows ?? []).map((r) => {
                          const isBelowKkm =
                            r.finalAdj !== null && r.finalAdj < (liveSheet?.classInfo.kkm ?? 75);
                          const isOverridden = r.finalManualOverride !== null;
                          const isEditingOvr = editingOverride?.studentId === r.studentId;
                          const renderCell = (
                            adj: number | null,
                            raw: number | null,
                            changed: boolean,
                          ) => (
                            <span>
                              <span
                                className={
                                  changed
                                    ? 'font-semibold text-blue-700'
                                    : raw === 0
                                      ? 'font-semibold text-red-600'
                                      : ''
                                }
                              >
                                {adj ?? '—'}
                              </span>
                              {changed && raw !== null && (
                                <span className="ml-1 text-[10px] text-slate-400">({raw})</span>
                              )}
                            </span>
                          );

                          return (
                            <tr key={r.studentId} className="hover:bg-slate-50">
                              <td className="px-2 py-1.5 text-center text-slate-500">
                                {r.noUrut}
                              </td>
                              <td className="px-2.5 py-1.5 font-medium whitespace-nowrap text-slate-900">
                                {r.name}
                              </td>
                              <td className="px-2 py-1.5 text-center">
                                {renderCell(
                                  r.cells.ns1.adjusted,
                                  r.cells.ns1.raw,
                                  r.cells.ns1.isAdjusted,
                                )}
                              </td>
                              <td className="px-2 py-1.5 text-center">
                                {renderCell(
                                  r.cells.ns2.adjusted,
                                  r.cells.ns2.raw,
                                  r.cells.ns2.isAdjusted,
                                )}
                              </td>
                              <td className="px-2 py-1.5 text-center text-slate-400">
                                {renderCell(
                                  r.cells.ns3.adjusted,
                                  r.cells.ns3.raw,
                                  r.cells.ns3.isAdjusted,
                                )}
                              </td>
                              <td className="px-2 py-1.5 text-center text-slate-700">
                                {renderCell(
                                  r.rerataAdj,
                                  r.rerataRaw,
                                  r.rerataAdj !== r.rerataRaw,
                                )}
                              </td>
                              <td className="px-2 py-1.5 text-center">
                                {renderCell(
                                  r.sasEffAdj,
                                  r.sasEffRaw,
                                  r.cells.sas_akhir.isAdjusted,
                                )}
                              </td>
                              <td
                                className={`bg-slate-50 px-2.5 py-1.5 text-center font-bold ${
                                  isOverridden
                                    ? 'text-purple-700'
                                    : isBelowKkm
                                      ? 'text-red-600'
                                      : r.finalIsAdjusted
                                        ? 'text-blue-700'
                                        : 'text-slate-900'
                                }`}
                              >
                                {r.finalAdj ?? '—'}
                                {r.finalIsAdjusted && r.finalRaw !== null && (
                                  <span className="ml-1 text-[10px] font-normal text-slate-400">
                                    ({r.finalRaw})
                                  </span>
                                )}
                              </td>
                              <td
                                onClick={() => {
                                  if (!isEditingOvr) {
                                    setEditingOverride({
                                      studentId: r.studentId,
                                      value: isOverridden ? String(r.finalManualOverride) : '',
                                    });
                                  }
                                }}
                                className={`cursor-pointer px-2 py-1 text-center ${
                                  isOverridden
                                    ? 'bg-purple-50/70'
                                    : 'hover:bg-purple-50/40'
                                }`}
                                title="Klik untuk set override Nilai Akhir manual (0–100)"
                              >
                                {isEditingOvr ? (
                                  <input
                                    autoFocus
                                    type="number"
                                    min={0}
                                    max={100}
                                    placeholder={String(r.finalAdj ?? '')}
                                    value={editingOverride.value}
                                    onFocus={(e) => e.currentTarget.select()}
                                    onWheel={(e) => e.currentTarget.blur()}
                                    onChange={(e) =>
                                      setEditingOverride({
                                        ...editingOverride,
                                        value: e.target.value,
                                      })
                                    }
                                    onBlur={() => commitFinalOverride()}
                                    onKeyDown={(e) => {
                                      if (e.key === 'Enter') {
                                        e.preventDefault();
                                        commitFinalOverride(e.shiftKey ? 'up' : 'down');
                                      } else if (e.key === 'ArrowDown') {
                                        e.preventDefault();
                                        commitFinalOverride('down');
                                      } else if (e.key === 'ArrowUp') {
                                        e.preventDefault();
                                        commitFinalOverride('up');
                                      } else if (e.key === 'Escape') {
                                        setOverrideErr('');
                                        setEditingOverride(null);
                                      }
                                    }}
                                    className="h-6 w-14 rounded border border-purple-500 bg-white px-1 text-center text-xs font-semibold focus:outline-none"
                                  />
                                ) : isOverridden ? (
                                  <span className="inline-flex items-center gap-1 rounded bg-purple-100 px-1.5 py-0.5 text-[11px] font-bold text-purple-800">
                                    {r.finalManualOverride}
                                    <button
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        clearSingleOverride(r.studentId);
                                      }}
                                      className="text-purple-600 hover:text-red-600"
                                      title="Hapus override"
                                    >
                                      <X className="h-3 w-3" />
                                    </button>
                                  </span>
                                ) : (
                                  <span className="text-[11px] text-slate-300 hover:text-purple-600">
                                    + Set
                                  </span>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              ) : previewTab === 'classes' ? (
                <div className="max-h-[380px] overflow-auto rounded border border-slate-200">
                  <table className="w-full text-left text-xs">
                    <thead className="sticky top-0 bg-slate-50 text-slate-600">
                      <tr>
                        <th className="px-2.5 py-2 font-medium">Kelas</th>
                        <th className="px-2.5 py-2 text-right font-medium">Rata2 Asli → Baru</th>
                        <th className="px-2.5 py-2 text-right font-medium">
                          Min–Max (&gt;0) Baru
                        </th>
                        <th className="px-2.5 py-2 text-right font-medium">Tuntas Asli → Baru</th>
                        <th className="px-2.5 py-2 text-right font-medium">Naik</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {preview.classSummaries.map((cs) => (
                        <tr
                          key={cs.classId}
                          onClick={() => {
                            setLiveSheetClassId(cs.classId);
                            setPreviewTab('orek');
                          }}
                          className="cursor-pointer hover:bg-slate-50"
                          title="Klik untuk buka Orek-Orekan Live kelas ini"
                        >
                          <td className="px-2.5 py-1.5 font-semibold text-slate-900">
                            {cs.className}
                          </td>
                          <td className="px-2.5 py-1.5 text-right">
                            <span className="text-slate-400">{cs.avgBefore ?? '-'}</span> →{' '}
                            <strong className="text-slate-900">{cs.avgAfter ?? '-'}</strong>
                          </td>
                          <td className="px-2.5 py-1.5 text-right text-slate-700">
                            {cs.minAfter ?? '-'} – {cs.maxAfter ?? '-'}
                          </td>
                          <td className="px-2.5 py-1.5 text-right">
                            <span className="text-slate-400">{cs.passRateBefore ?? 0}%</span> →{' '}
                            <strong className="text-emerald-700">{cs.passRateAfter ?? 0}%</strong>
                          </td>
                          <td className="px-2.5 py-1.5 text-right font-medium text-blue-700">
                            {cs.changedCount}/{cs.studentCount}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className="max-h-[380px] overflow-auto rounded border border-slate-200">
                  <table className="w-full text-left text-xs">
                    <thead className="sticky top-0 bg-slate-50 text-slate-600">
                      <tr>
                        <th className="px-2.5 py-2 font-medium">Kelas</th>
                        <th className="px-2.5 py-2 font-medium">Nama Murid</th>
                        <th className="px-2.5 py-2 text-right font-medium">Asli</th>
                        <th className="px-2.5 py-2 text-right font-medium">Baru</th>
                        <th className="px-2.5 py-2 text-right font-medium">+Selisih</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {filteredStudentRows.slice(0, 250).map((r, i) => (
                        <tr key={i} className="hover:bg-slate-50">
                          <td className="px-2.5 py-1.5 font-medium text-slate-800">
                            {r.className}
                          </td>
                          <td className="px-2.5 py-1.5 text-slate-700">{r.studentName}</td>
                          <td className="px-2.5 py-1.5 text-right text-slate-500">
                            {r.beforeVal ?? '—'}
                          </td>
                          <td className="px-2.5 py-1.5 text-right font-semibold text-slate-900">
                            {r.afterVal ?? '—'}
                          </td>
                          <td className="px-2.5 py-1.5 text-right">
                            {r.delta !== null && r.delta !== 0 ? (
                              <span
                                className={
                                  r.delta > 0 ? 'font-medium text-emerald-600' : 'text-red-600'
                                }
                              >
                                {r.delta > 0 ? `+${r.delta}` : r.delta}
                              </span>
                            ) : (
                              <span className="text-slate-300">0</span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
