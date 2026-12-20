import { useEffect, useRef, useState } from 'react';
import {
  Plus,
  Search,
  Settings2,
  Trash2,
  AlertCircle,
  Wand2,
  Printer,
  Sliders,
} from 'lucide-react';
import { api, ANOMALY_LABELS } from '../api';
import type {
  AdjustmentMode,
  AdjustmentTarget,
  ClassRecord,
  ClassSheetResponse,
  ComputedStudentRow,
  NsConfigItem,
  ScoreComponent,
} from '../types';

interface Props {
  classes: ClassRecord[];
  selectedClassId: number | null;
  highlightStudentId?: number | null;
  onSelectClass: (id: number) => void;
  onOpenKatrolForClass?: (classId: number) => void;
  onClassesChanged: () => void;
}

type SortKey = 'no' | 'name' | 'ns1' | 'ns2' | 'ns3' | 'pts' | 'rerata' | 'sas_akhir' | 'final';

export function GradebookPage({
  classes,
  selectedClassId,
  highlightStudentId,
  onSelectClass,
  onOpenKatrolForClass,
  onClassesChanged,
}: Props) {
  const [sheet, setSheet] = useState<ClassSheetResponse | null>(null);
  const [initialLoading, setInitialLoading] = useState(false);
  const [viewMode, setViewMode] = useState<'adjusted' | 'raw'>('adjusted');
  const [filterMode, setFilterMode] = useState<
    'all' | 'empty' | 'zero' | 'below_kkm' | 'anomaly'
  >('all');
  const [search, setSearch] = useState('');
  const [sortBy, setSortBy] = useState<{ key: SortKey; dir: 'asc' | 'desc' }>({
    key: 'no',
    dir: 'asc',
  });

  const [showExtraNs, setShowExtraNs] = useState(false);
  const [showExcelCols, setShowExcelCols] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [showBulkTools, setShowBulkTools] = useState(false);
  const [showLiveKatrol, setShowLiveKatrol] = useState(false);

  // Inline Live Katrol state
  const [katrolScope, setKatrolScope] = useState<'class' | 'global'>('global');
  const [katrolTarget, setKatrolTarget] = useState<AdjustmentTarget>('final_score');
  const [katrolMode, setKatrolMode] = useState<AdjustmentMode>('piecewise');
  const [katrolMin, setKatrolMin] = useState<number>(75);
  const [katrolMid, setKatrolMid] = useState<number>(82);
  const [katrolMax, setKatrolMax] = useState<number>(95);
  const [katrolBoost, setKatrolBoost] = useState<number>(10);
  const [katrolDirty, setKatrolDirty] = useState(false);

  const [newStudentName, setNewStudentName] = useState('');
  const [editingCell, setEditingCell] = useState<{
    studentId: number;
    component: ScoreComponent | 'notes';
    mode: 'raw' | 'override';
    value: string;
  } | null>(null);
  const committingRef = useRef(false);
  const [savingMsg, setSavingMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [justSavedKey, setJustSavedKey] = useState<string | null>(null);

  // Settings draft
  const [kkmDraft, setKkmDraft] = useState(75);
  const [wRerataDraft, setWRerataDraft] = useState(3);
  const [wSasDraft, setWSasDraft] = useState(1);
  const [denomDraft, setDenomDraft] = useState<'filled' | 'fixed'>('fixed');
  const [sasModeDraft, setSasModeDraft] = useState<'excel_exact' | 'fallback_ns3'>('excel_exact');
  const [applyAllDraft, setApplyAllDraft] = useState(false);
  const [nsDraft, setNsDraft] = useState<NsConfigItem[]>([]);

  // Bulk tools state
  const [bulkScope, setBulkScope] = useState<'class' | 'all'>('class');
  const [bulkComp, setBulkComp] = useState<ScoreComponent>('ns2');
  const [bulkFillVal, setBulkFillVal] = useState('80');
  const [bulkOnlyEmpty, setBulkOnlyEmpty] = useState(true);
  const [bulkBonus, setBulkBonus] = useState('5');

  // Silent load keeps DOM mounted so scroll position and active inputs NEVER jump
  const loadSheet = async (classId: number, opts?: { syncDrafts?: boolean; showSpinner?: boolean }) => {
    if (opts?.showSpinner) setInitialLoading(true);
    try {
      const res = await api.getClassSheet(classId);
      setSheet(res);
      if (opts?.syncDrafts) {
        setKkmDraft(res.classInfo.kkm);
        setWRerataDraft(res.classInfo.weight_rerata);
        setWSasDraft(res.classInfo.weight_sas);
        setDenomDraft(res.classInfo.denom_mode);
        setSasModeDraft(res.classInfo.sas_mode ?? 'excel_exact');
        setNsDraft(res.nsConfig);
      }
    } finally {
      if (opts?.showSpinner) setInitialLoading(false);
    }
  };

  useEffect(() => {
    if (selectedClassId) {
      setEditingCell(null);
      if (showLiveKatrol) {
        api
          .previewClassSheet(selectedClassId, {
            scope: katrolScope === 'global' ? 'global' : String(selectedClassId),
            target_component: katrolTarget,
            mode: katrolMode,
            min_target: katrolMin,
            mid_target: katrolMid,
            max_target: katrolMax,
            boost_points: katrolBoost,
            never_decrease: 1,
            exclude_zero: 1,
            apply_to_empty: 0,
          })
          .then(setSheet);
      } else {
        loadSheet(selectedClassId, {
          syncDrafts: true,
          showSpinner: sheet === null,
        });
      }
    }
  }, [selectedClassId]);

  // Live preview Orek-Orekan table whenever inline katrol controls change
  useEffect(() => {
    if (!showLiveKatrol || !selectedClassId) return;
    if (katrolMin < 0 || katrolMax > 100 || katrolMin > katrolMax) return;
    setViewMode('adjusted');
    api
      .previewClassSheet(selectedClassId, {
        scope: katrolScope === 'global' ? 'global' : String(selectedClassId),
        target_component: katrolTarget,
        mode: katrolMode,
        min_target: katrolMin,
        mid_target: katrolMid,
        max_target: katrolMax,
        boost_points: katrolBoost,
        never_decrease: 1,
        exclude_zero: 1,
        apply_to_empty: 0,
      })
      .then(setSheet);
  }, [
    showLiveKatrol,
    selectedClassId,
    katrolScope,
    katrolTarget,
    katrolMode,
    katrolMin,
    katrolMid,
    katrolMax,
    katrolBoost,
  ]);

  const handleCloseLiveKatrol = () => {
    setShowLiveKatrol(false);
    setKatrolDirty(false);
    if (selectedClassId) {
      loadSheet(selectedClassId);
    }
  };

  const handleSaveLiveKatrol = async () => {
    if (!selectedClassId) return;
    await api.saveAdjustment({
      scope: katrolScope === 'global' ? 'global' : String(selectedClassId),
      target_component: katrolTarget,
      mode: katrolMode,
      min_target: katrolMin,
      mid_target: katrolMid,
      max_target: katrolMax,
      boost_points: katrolBoost,
      never_decrease: 1,
      exclude_zero: 1,
      apply_to_empty: 0,
      active: katrolMode === 'none' ? 0 : 1,
    });
    setKatrolDirty(false);
    setSavingMsg('Katrol disimpan');
    setTimeout(() => setSavingMsg(''), 2000);
    onClassesChanged();
    loadSheet(selectedClassId);
  };

  const activeNsCols = (sheet?.nsConfig ?? []).filter(
    (c) =>
      c.active ||
      c.key === 'ns3' ||
      (showExtraNs && ['ns4', 'ns5', 'ns6', 'ns7', 'ns8', 'ns9', 'ns10'].includes(c.key)),
  );

  const editableComponents: ScoreComponent[] = [
    ...activeNsCols.map((c) => c.key),
    'sas_akhir',
  ];

  const filteredRows = (sheet?.rows ?? [])
    .filter((r) => {
      // Keep the row currently being edited visible so it never disappears mid-typing
      if (editingCell && editingCell.studentId === r.studentId) return true;
      if (search.trim() && !r.name.toLowerCase().includes(search.trim().toLowerCase())) {
        return false;
      }
      if (filterMode === 'empty') {
        return r.cells.ns1.raw === null || r.cells.sas_akhir.raw === null;
      }
      if (filterMode === 'zero') {
        return r.anomalies.some((a) => a.type === 'zero_score');
      }
      if (filterMode === 'below_kkm') {
        const val = viewMode === 'adjusted' ? r.finalAdj : r.finalRaw;
        return val !== null && val < (sheet?.classInfo.kkm ?? 75);
      }
      if (filterMode === 'anomaly') {
        return r.anomalies.length > 0;
      }
      return true;
    })
    .sort((a, b) => {
      const mul = sortBy.dir === 'asc' ? 1 : -1;
      const getVal = (row: ComputedStudentRow): number | string => {
        const adj = viewMode === 'adjusted';
        switch (sortBy.key) {
          case 'no':
            return row.noUrut;
          case 'name':
            return row.name;
          case 'ns1':
            return (adj ? row.cells.ns1.adjusted : row.cells.ns1.raw) ?? -1;
          case 'ns2':
            return (adj ? row.cells.ns2.adjusted : row.cells.ns2.raw) ?? -1;
          case 'ns3':
            return (adj ? row.cells.ns3.adjusted : row.cells.ns3.raw) ?? -1;
          case 'pts':
            return (adj ? row.ptsAdj : row.ptsRaw) ?? -1;
          case 'rerata':
            return (adj ? row.rerataAdj : row.rerataRaw) ?? -1;
          case 'sas_akhir':
            return (adj ? row.sasEffAdj : row.sasEffRaw) ?? -1;
          case 'final':
            return (adj ? row.finalAdj : row.finalRaw) ?? -1;
        }
      };
      const va = getVal(a);
      const vb = getVal(b);
      if (typeof va === 'string' && typeof vb === 'string') {
        return va.localeCompare(vb) * mul;
      }
      return ((va as number) - (vb as number)) * mul;
    });

  const commitCellEdit = async (nextAction?: 'down' | 'up' | 'right' | 'left') => {
    if (committingRef.current || !editingCell || !selectedClassId) return;
    const currentEdit = editingCell;
    const { studentId, component, mode, value } = currentEdit;

    // Validate numeric score bounds (0..100) to prevent accidental typos like 850 or -5
    let parsedScore: number | null = null;
    if (component !== 'notes') {
      const trimmed = value.trim();
      if (trimmed !== '') {
        const n = Number(trimmed);
        if (!Number.isFinite(n) || n < 0 || n > 100) {
          setErrorMsg(`Nilai tidak valid (${trimmed}). Masukkan angka antara 0 – 100.`);
          setTimeout(() => setErrorMsg(''), 3000);
          return;
        }
        parsedScore = Math.round(n * 100) / 100;
      }
    }

    committingRef.current = true;
    setErrorMsg('');

    // Compute next target cell synchronously BEFORE network call so focus never drops or jumps!
    let nextEditState: typeof currentEdit | null = null;
    if (nextAction && component !== 'notes') {
      const rowIdx = filteredRows.findIndex((r) => r.studentId === studentId);
      const colIdx = editableComponents.indexOf(component);

      if ((nextAction === 'down' || nextAction === 'up') && rowIdx >= 0) {
        const targetIdx = nextAction === 'down' ? rowIdx + 1 : rowIdx - 1;
        if (targetIdx >= 0 && targetIdx < filteredRows.length) {
          const nextRow = filteredRows[targetIdx];
          const nextCell = nextRow.cells[component];
          nextEditState = {
            studentId: nextRow.studentId,
            component,
            mode: 'raw',
            value: nextCell.raw !== null ? String(nextCell.raw) : '',
          };
        }
      } else if ((nextAction === 'right' || nextAction === 'left') && rowIdx >= 0 && colIdx >= 0) {
        const targetColIdx = nextAction === 'right' ? colIdx + 1 : colIdx - 1;
        if (targetColIdx >= 0 && targetColIdx < editableComponents.length) {
          const nextComp = editableComponents[targetColIdx];
          const curRow = filteredRows[rowIdx];
          nextEditState = {
            studentId: curRow.studentId,
            component: nextComp,
            mode: 'raw',
            value: curRow.cells[nextComp].raw !== null ? String(curRow.cells[nextComp].raw) : '',
          };
        }
      }
    }

    // Optimistically update local sheet cell immediately for instant visual feedback
    if (sheet) {
      setSheet((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          rows: prev.rows.map((r) => {
            if (r.studentId !== studentId) return r;
            if (component === 'notes') {
              return { ...r, notes: value };
            }
            const oldCell = r.cells[component];
            const updatedCell =
              mode === 'override'
                ? {
                    ...oldCell,
                    manualOverride: parsedScore,
                    adjusted: parsedScore ?? oldCell.raw,
                    isManualOverride: parsedScore !== null,
                  }
                : {
                    ...oldCell,
                    raw: parsedScore,
                    adjusted: oldCell.isManualOverride ? oldCell.adjusted : parsedScore,
                  };
            return {
              ...r,
              cells: { ...r.cells, [component]: updatedCell },
            };
          }),
        };
      });
    }

    setEditingCell(nextEditState);
    // Allow immediate typing in the newly focused cell while saving in background
    setTimeout(() => {
      committingRef.current = false;
    }, 0);

    try {
      const curRow = sheet?.rows.find((r) => r.studentId === studentId);
      const unchanged =
        component === 'notes'
          ? curRow?.notes === value
          : mode === 'override'
            ? curRow?.cells[component].manualOverride === parsedScore
            : curRow?.cells[component].raw === parsedScore;

      if (!unchanged) {
        if (component === 'notes') {
          await api.patchScores([{ studentId, notes: value }]);
        } else if (mode === 'override') {
          await api.patchScores([{ studentId, component, manualOverride: parsedScore }]);
        } else {
          await api.patchScores([{ studentId, component, rawScore: parsedScore }]);
        }
        setJustSavedKey(`${studentId}:${component}`);
        setSavingMsg('Tersimpan');
        setTimeout(() => {
          setSavingMsg('');
          setJustSavedKey((k) => (k === `${studentId}:${component}` ? null : k));
        }, 1200);
        // Silent refresh updates computed Rerata, Nilai Akhir, and Anomalies in-place without scroll jump
        await loadSheet(selectedClassId);
      }
    } catch (err) {
      setErrorMsg((err as Error).message);
    }
  };

  const handleSaveSettings = async () => {
    if (!selectedClassId) return;
    await api.updateClass(selectedClassId, {
      kkm: kkmDraft,
      weight_rerata: wRerataDraft,
      weight_sas: wSasDraft,
      denom_mode: denomDraft,
      sas_mode: sasModeDraft,
      nsConfig: nsDraft,
      applyToAllClasses: applyAllDraft,
    });
    setShowSettings(false);
    setApplyAllDraft(false);
    onClassesChanged();
    loadSheet(selectedClassId, { syncDrafts: true });
  };

  const runBulk = async (payload: Parameters<typeof api.bulkAll>[0]) => {
    if (!selectedClassId) return;
    if (payload.action === 'fill_component' && (Number(bulkFillVal) < 0 || Number(bulkFillVal) > 100)) {
      setErrorMsg('Nilai isi massal harus antara 0 – 100.');
      return;
    }
    const res =
      bulkScope === 'all'
        ? await api.bulkAll(payload)
        : await api.bulkClass(selectedClassId, payload);
    setSavingMsg(`${res.affected} sel diperbarui`);
    setTimeout(() => setSavingMsg(''), 2500);
    loadSheet(selectedClassId);
  };

  const handleAddStudent = async () => {
    if (!selectedClassId || !newStudentName.trim()) return;
    await api.addStudent(selectedClassId, newStudentName.trim());
    setNewStudentName('');
    loadSheet(selectedClassId);
  };

  const handleDeleteStudent = async (studentId: number, name: string) => {
    if (!selectedClassId) return;
    if (!confirm(`Hapus siswa "${name}" dari kelas ini?`)) return;
    await api.deleteStudent(studentId);
    loadSheet(selectedClassId);
  };

  const toggleSort = (key: SortKey) => {
    setSortBy((prev) =>
      prev.key === key ? { key, dir: prev.dir === 'asc' ? 'desc' : 'asc' } : { key, dir: 'asc' },
    );
  };

  if (!selectedClassId) {
    return <div className="p-8 text-sm text-slate-500">Pilih kelas terlebih dahulu.</div>;
  }

  return (
    <div className="space-y-3">
      {/* Print Header */}
      <div className="hidden print-only mb-4 border-b border-slate-400 pb-2 text-center">
        <div className="text-sm font-bold">DAFTAR NILAI — SMA NEGERI 5 SEMARANG</div>
        <div className="text-xs">
          Kelas: {sheet?.classInfo.name} | Mata Pelajaran: {sheet?.classInfo.subject} | Semester:{' '}
          {sheet?.classInfo.semester} | KKM: {sheet?.classInfo.kkm}
        </div>
      </div>

      {/* Class Strip */}
      <div className="no-print flex flex-wrap items-center gap-1.5 rounded-lg border border-slate-200 bg-white p-2">
        {classes.map((c) => (
          <button
            key={c.id}
            onClick={() => onSelectClass(c.id)}
            className={`rounded-md px-2.5 py-1 text-xs font-medium transition ${
              c.id === selectedClassId
                ? 'bg-slate-900 text-white'
                : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            {c.name}
          </button>
        ))}
      </div>

      {/* Toolbar */}
      <div className="no-print flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white p-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="absolute top-2 left-2.5 h-3.5 w-3.5 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari nama siswa..."
              className="rounded-md border border-slate-200 py-1 pr-2.5 pl-8 text-xs focus:border-slate-400 focus:outline-none"
            />
          </div>

          <select
            value={filterMode}
            onChange={(e) => setFilterMode(e.target.value as typeof filterMode)}
            className="rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs"
          >
            <option value="all">Semua ({sheet?.rows.length ?? 0})</option>
            <option value="empty">NS1/SAS Kosong</option>
            <option value="zero">Ada Nilai 0</option>
            <option value="below_kkm">Di Bawah KKM</option>
            <option value="anomaly">Ada Anomali</option>
          </select>

          <button
            onClick={() => setShowExtraNs((v) => !v)}
            className="rounded-md border border-slate-200 px-2.5 py-1 text-xs text-slate-700 hover:bg-slate-50"
          >
            {showExtraNs ? 'Sembunyikan NS4–10' : 'Tampilkan NS4–10'}
          </button>

          <button
            onClick={() => setShowBulkTools((v) => !v)}
            className="inline-flex items-center gap-1 rounded-md border border-blue-200 bg-blue-50 px-2.5 py-1 text-xs font-medium text-blue-800 hover:bg-blue-100"
          >
            <Wand2 className="h-3.5 w-3.5" />
            Aksi Massal
          </button>

          <button
            onClick={() => {
              if (showLiveKatrol) {
                handleCloseLiveKatrol();
              } else {
                setShowLiveKatrol(true);
              }
            }}
            className={`inline-flex items-center gap-1 rounded-md border px-2.5 py-1 text-xs font-medium transition ${
              showLiveKatrol
                ? 'border-emerald-700 bg-emerald-700 text-white'
                : 'border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
            }`}
          >
            <Sliders className="h-3.5 w-3.5" />
            Live Katrol
          </button>

          <button
            onClick={() => setShowSettings((v) => !v)}
            className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <Settings2 className="h-3.5 w-3.5" />
            Rumus & KKM
          </button>

          <button
            onClick={() => window.print()}
            className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <Printer className="h-3.5 w-3.5" />
            Cetak / PDF
          </button>
        </div>

        <div className="flex items-center gap-2">
          {errorMsg && <span className="text-xs font-semibold text-red-600">{errorMsg}</span>}
          {savingMsg && <span className="text-xs font-medium text-emerald-600">{savingMsg}</span>}
          <div className="inline-flex rounded-md border border-slate-200 p-0.5 text-xs">
            <button
              onClick={() => setViewMode('adjusted')}
              className={`rounded px-2.5 py-1 font-medium ${
                viewMode === 'adjusted' ? 'bg-blue-600 text-white' : 'text-slate-600'
              }`}
            >
              Disesuaikan
            </button>
            <button
              onClick={() => setViewMode('raw')}
              className={`rounded px-2.5 py-1 font-medium ${
                viewMode === 'raw' ? 'bg-slate-800 text-white' : 'text-slate-600'
              }`}
            >
              Asli
            </button>
          </div>
        </div>
      </div>

      {/* Inline Live Katrol Bar */}
      {showLiveKatrol && (
        <div className="no-print rounded-lg border border-emerald-300 bg-emerald-50/50 p-3.5 text-xs shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded bg-emerald-700 px-2 py-0.5 text-[11px] font-bold text-white">
                LIVE PREVIEW KATROL
              </span>
              <span className="text-slate-700">
                Rata-rata <strong>{sheet?.classInfo.name}</strong>:{' '}
                <span className="text-slate-500">{sheet?.stats.avgFinalRaw ?? '-'}</span> →{' '}
                <strong className="text-blue-700">{sheet?.stats.avgFinalAdj ?? '-'}</strong> ·
                Tuntas: <strong className="text-emerald-700">{sheet?.stats.passRateAdj ?? 0}%</strong>
                {katrolDirty && (
                  <span className="ml-2 text-amber-700 font-medium">(Belum disimpan)</span>
                )}
              </span>
            </div>

            <div className="flex items-center gap-2">
              {onOpenKatrolForClass && (
                <button
                  onClick={() => onOpenKatrolForClass(selectedClassId)}
                  className="text-blue-700 underline hover:text-blue-900"
                >
                  Pemerataan 14 Kelas →
                </button>
              )}
              <button
                onClick={handleCloseLiveKatrol}
                className="rounded border border-slate-300 bg-white px-2.5 py-1 text-slate-700 hover:bg-slate-50"
              >
                Tutup Preview
              </button>
              <button
                onClick={handleSaveLiveKatrol}
                className="rounded bg-blue-600 px-3 py-1 font-medium text-white hover:bg-blue-700"
              >
                Terapkan & Simpan
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-end gap-2.5 border-t border-emerald-200/80 pt-2.5">
            <div>
              <span className="block text-[11px] text-slate-600">Metode Katrol</span>
              <div className="mt-0.5 inline-flex flex-wrap gap-1 rounded border border-slate-200 bg-white p-0.5">
                {(
                  [
                    ['piecewise', 'Anti-Numpuk KKM'],
                    ['linear', 'Meratakan Kelas'],
                    ['root', 'Kurva Akar'],
                    ['boost', '+Poin'],
                    ['floor', 'Floor KKM'],
                    ['none', 'Asli / Reset'],
                  ] as Array<[AdjustmentMode, string]>
                ).map(([m, lbl]) => (
                  <button
                    key={m}
                    onClick={() => {
                      setKatrolMode(m);
                      setKatrolDirty(true);
                    }}
                    className={`rounded px-2 py-1 text-[11px] font-medium transition ${
                      katrolMode === m
                        ? 'bg-slate-900 text-white'
                        : 'text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    {lbl}
                  </button>
                ))}
              </div>
            </div>

            <label>
              <span className="block text-[11px] text-slate-600">Cakupan</span>
              <select
                value={katrolScope}
                onChange={(e) => {
                  setKatrolScope(e.target.value as 'class' | 'global');
                  setKatrolDirty(true);
                }}
                className="mt-0.5 rounded border border-slate-300 bg-white px-2 py-1"
              >
                <option value="global">Semua 14 Kelas</option>
                <option value="class">Hanya {sheet?.classInfo.name}</option>
              </select>
            </label>

            <label>
              <span className="block text-[11px] text-slate-600">Komponen</span>
              <select
                value={katrolTarget}
                onChange={(e) => {
                  setKatrolTarget(e.target.value as AdjustmentTarget);
                  setKatrolDirty(true);
                }}
                className="mt-0.5 rounded border border-slate-300 bg-white px-2 py-1"
              >
                <option value="final_score">Nilai Akhir</option>
                <option value="ns1">NS1 (Pra)</option>
                <option value="ns2">NS2 (Catatan)</option>
                <option value="sas_akhir">N SAS/SAT</option>
              </select>
            </label>

            {katrolMode === 'boost' && (
              <label>
                <span className="block text-[11px] font-medium text-emerald-800">+Poin</span>
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={katrolBoost}
                  onChange={(e) => {
                    setKatrolBoost(Number(e.target.value));
                    setKatrolDirty(true);
                  }}
                  className="mt-0.5 w-16 rounded border border-emerald-400 bg-white px-2 py-1 font-semibold"
                />
              </label>
            )}

            {katrolMode !== 'none' && (
              <label>
                <span className="block text-[11px] text-slate-600">Min</span>
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={katrolMin}
                  onChange={(e) => {
                    setKatrolMin(Number(e.target.value));
                    setKatrolDirty(true);
                  }}
                  className="mt-0.5 w-16 rounded border border-slate-300 bg-white px-2 py-1 font-semibold"
                />
              </label>
            )}

            {katrolMode === 'piecewise' && (
              <label>
                <span className="block text-[11px] font-medium text-blue-700">Tengah</span>
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={katrolMid}
                  onChange={(e) => {
                    setKatrolMid(Number(e.target.value));
                    setKatrolDirty(true);
                  }}
                  className="mt-0.5 w-16 rounded border border-blue-400 bg-white px-2 py-1 font-semibold"
                />
              </label>
            )}

            {(katrolMode === 'piecewise' ||
              katrolMode === 'linear' ||
              katrolMode === 'root' ||
              katrolMode === 'boost') && (
              <label>
                <span className="block text-[11px] text-slate-600">Max</span>
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={katrolMax}
                  onChange={(e) => {
                    setKatrolMax(Number(e.target.value));
                    setKatrolDirty(true);
                  }}
                  className="mt-0.5 w-16 rounded border border-slate-300 bg-white px-2 py-1 font-semibold"
                />
              </label>
            )}
          </div>
        </div>
      )}

      {/* Bulk Tools Drawer */}
      {showBulkTools && (
        <div className="no-print rounded-lg border border-blue-200 bg-blue-50/40 p-4 text-xs">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div className="font-semibold text-slate-900">Aksi Massal Pengolahan Nilai</div>
            <div className="flex items-center gap-3">
              <label className="flex items-center gap-1">
                <input
                  type="radio"
                  checked={bulkScope === 'class'}
                  onChange={() => setBulkScope('class')}
                />
                Kelas {sheet?.classInfo.name} saja
              </label>
              <label className="flex items-center gap-1 font-medium text-blue-800">
                <input
                  type="radio"
                  checked={bulkScope === 'all'}
                  onChange={() => setBulkScope('all')}
                />
                Semua 14 Kelas
              </label>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <div className="rounded border border-slate-200 bg-white p-3">
              <div className="font-semibold text-slate-800">1. Reset Override Manual</div>
              <p className="mt-0.5 text-[11px] text-slate-500">
                Menghapus semua angka override manual (Shift+Klik) agar kembali mengikuti nilai asli
                dan aturan katrol.
              </p>
              <button
                onClick={() => runBulk({ action: 'clear_overrides' })}
                className="mt-2 rounded bg-slate-900 px-3 py-1 font-medium text-white hover:bg-slate-800"
              >
                Hapus Override Manual
              </button>
            </div>

            <div className="rounded border border-slate-200 bg-white p-3">
              <div className="font-semibold text-slate-800">2. Isi Nilai Massal</div>
              <div className="mt-1.5 flex items-center gap-1.5">
                <select
                  value={bulkComp}
                  onChange={(e) => setBulkComp(e.target.value as ScoreComponent)}
                  className="rounded border border-slate-300 px-1.5 py-1"
                >
                  <option value="ns1">NS1</option>
                  <option value="ns2">NS2 (Catatan)</option>
                  <option value="ns3">NS3</option>
                  <option value="sas_akhir">N SAS/SAT</option>
                </select>
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={bulkFillVal}
                  onChange={(e) => setBulkFillVal(e.target.value)}
                  className="w-16 rounded border border-slate-300 px-2 py-1"
                />
                <button
                  onClick={() =>
                    runBulk({
                      action: 'fill_component',
                      component: bulkComp,
                      value: Number(bulkFillVal),
                      onlyEmpty: bulkOnlyEmpty,
                    })
                  }
                  className="rounded bg-blue-600 px-2.5 py-1 font-medium text-white hover:bg-blue-700"
                >
                  Isi
                </button>
              </div>
              <label className="mt-1.5 flex items-center gap-1.5 text-[11px] text-slate-600">
                <input
                  type="checkbox"
                  checked={bulkOnlyEmpty}
                  onChange={(e) => setBulkOnlyEmpty(e.target.checked)}
                />
                Hanya yang masih kosong
              </label>
            </div>

            <div className="rounded border border-slate-200 bg-white p-3">
              <div className="font-semibold text-slate-800">3. Tambah Bonus (+Poin ke Nilai Asli)</div>
              <div className="mt-1.5 flex items-center gap-1.5">
                <select
                  value={bulkComp}
                  onChange={(e) => setBulkComp(e.target.value as ScoreComponent)}
                  className="rounded border border-slate-300 px-1.5 py-1"
                >
                  <option value="ns1">NS1</option>
                  <option value="ns2">NS2</option>
                  <option value="ns3">NS3</option>
                  <option value="sas_akhir">N SAS/SAT</option>
                </select>
                <input
                  type="number"
                  value={bulkBonus}
                  onChange={(e) => setBulkBonus(e.target.value)}
                  className="w-14 rounded border border-slate-300 px-2 py-1"
                />
                <button
                  onClick={() =>
                    runBulk({
                      action: 'add_bonus',
                      component: bulkComp,
                      delta: Number(bulkBonus),
                    })
                  }
                  className="rounded bg-emerald-600 px-2.5 py-1 font-medium text-white hover:bg-emerald-700"
                >
                  +Bonus
                </button>
              </div>
              <div className="mt-1 text-[11px] text-slate-400">
                Batas maks 100. (Gunakan menu Katrol jika ingin bonus tanpa mengubah nilai asli).
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Settings Drawer */}
      {showSettings && (
        <div className="no-print rounded-lg border border-slate-300 bg-white p-4 text-xs shadow-sm">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="font-semibold text-slate-900">
              Pengaturan Rumus & KKM ({sheet?.classInfo.name})
            </h3>
            <button
              onClick={() => setShowSettings(false)}
              className="text-slate-500 hover:text-slate-800"
            >
              Tutup
            </button>
          </div>
          <div className="grid gap-3 sm:grid-cols-5">
            <label className="block">
              <span className="text-slate-600">KKM</span>
              <input
                type="number"
                value={kkmDraft}
                onChange={(e) => setKkmDraft(Number(e.target.value))}
                className="mt-1 w-full rounded border border-slate-300 px-2 py-1"
              />
            </label>
            <label className="block">
              <span className="text-slate-600">Bobot Rerata Sumatif</span>
              <input
                type="number"
                value={wRerataDraft}
                onChange={(e) => setWRerataDraft(Number(e.target.value))}
                className="mt-1 w-full rounded border border-slate-300 px-2 py-1"
              />
            </label>
            <label className="block">
              <span className="text-slate-600">Bobot SAS Akhir</span>
              <input
                type="number"
                value={wSasDraft}
                onChange={(e) => setWSasDraft(Number(e.target.value))}
                className="mt-1 w-full rounded border border-slate-300 px-2 py-1"
              />
            </label>
            <label className="block">
              <span className="text-slate-600">Pembagi Rerata NS (X7)</span>
              <select
                value={denomDraft}
                onChange={(e) => setDenomDraft(e.target.value as 'filled' | 'fixed')}
                className="mt-1 w-full rounded border border-slate-300 px-2 py-1"
              >
                <option value="fixed">Persis Excel (Semua kolom aktif)</option>
                <option value="filled">Hanya kolom terisi</option>
              </select>
            </label>
            <label className="block">
              <span className="text-slate-600">Mode N SAS/SAT (Z9)</span>
              <select
                value={sasModeDraft}
                onChange={(e) =>
                  setSasModeDraft(e.target.value as 'excel_exact' | 'fallback_ns3')
                }
                className="mt-1 w-full rounded border border-slate-300 px-2 py-1"
              >
                <option value="excel_exact">Persis Excel (Z kosong = 0)</option>
                <option value="fallback_ns3">Otomatis pakai NS3 jika Z kosong</option>
              </select>
            </label>
          </div>

          <div className="mt-3 border-t border-slate-200 pt-3">
            <div className="mb-2 font-medium text-slate-700">Kolom Sumatif (NS1–NS10)</div>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
              {nsDraft.map((item, idx) => (
                <div key={item.key} className="rounded border border-slate-200 p-2">
                  <div className="flex items-center justify-between">
                    <label className="flex items-center gap-1 font-medium">
                      <input
                        type="checkbox"
                        checked={item.active}
                        onChange={(e) => {
                          const copy = [...nsDraft];
                          copy[idx] = {
                            ...item,
                            active: e.target.checked,
                            weight: e.target.checked ? (item.weight || 1) : 0,
                          };
                          setNsDraft(copy);
                        }}
                      />
                      {item.key.toUpperCase()}
                    </label>
                    <input
                      type="number"
                      min={0}
                      className="w-12 rounded border border-slate-200 px-1 py-0.5 text-right"
                      value={item.weight}
                      onChange={(e) => {
                        const w = Math.max(0, Number(e.target.value) || 0);
                        const copy = [...nsDraft];
                        copy[idx] = { ...item, weight: w, active: w > 0 };
                        setNsDraft(copy);
                      }}
                    />
                  </div>
                  <input
                    type="text"
                    className="mt-1 w-full rounded border border-slate-200 px-1.5 py-0.5 text-[11px]"
                    value={item.label}
                    onChange={(e) => {
                      const copy = [...nsDraft];
                      copy[idx] = { ...item, label: e.target.value };
                      setNsDraft(copy);
                    }}
                  />
                </div>
              ))}
            </div>
          </div>

          <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-4 text-slate-700">
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={applyAllDraft}
                  onChange={(e) => setApplyAllDraft(e.target.checked)}
                />
                <span>Terapkan pengaturan rumus & KKM ini ke semua 14 kelas</span>
              </label>
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={showExcelCols}
                  onChange={(e) => setShowExcelCols(e.target.checked)}
                />
                <span>Tampilkan kolom Rapor PTS & Jml Bobot</span>
              </label>
            </div>
            <button
              onClick={handleSaveSettings}
              className="rounded-md bg-slate-900 px-4 py-1.5 font-medium text-white hover:bg-slate-800"
            >
              Simpan Pengaturan
            </button>
          </div>
        </div>
      )}

      {/* Spreadsheet Table */}
      <div className="overflow-hidden rounded-lg border border-slate-200 bg-white">
        {initialLoading && !sheet ? (
          <div className="p-6 text-xs text-slate-500">Memuat tabel kelas...</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead className="bg-slate-100 text-slate-700">
                <tr>
                  <th
                    onClick={() => toggleSort('no')}
                    title="Klik untuk urutkan"
                    className="w-10 cursor-pointer border-b border-slate-200 px-2.5 py-2 text-center hover:bg-slate-200/60"
                  >
                    No
                  </th>
                  <th
                    onClick={() => toggleSort('name')}
                    title="Klik untuk urutkan"
                    className="min-w-[13rem] cursor-pointer border-b border-slate-200 px-2.5 py-2 hover:bg-slate-200/60"
                  >
                    Nama Murid
                  </th>
                  {activeNsCols.map((c) => (
                    <th
                      key={c.key}
                      onClick={() =>
                        ['ns1', 'ns2', 'ns3'].includes(c.key) && toggleSort(c.key as SortKey)
                      }
                      className="w-20 min-w-[5rem] cursor-pointer border-b border-slate-200 px-2 py-2 text-center hover:bg-slate-200/60"
                    >
                      <div>{c.label}</div>
                      <div className="text-[10px] font-normal text-slate-500">
                        bobot {c.active && c.weight > 0 ? c.weight : '—'}
                      </div>
                    </th>
                  ))}
                  {showExcelCols && (
                    <>
                      <th
                        onClick={() => toggleSort('pts')}
                        className="w-18 cursor-pointer border-b border-slate-200 px-2 py-2 text-center hover:bg-slate-200/60"
                      >
                        <div>Rapor PTS</div>
                        <div className="text-[10px] font-normal text-slate-500">W</div>
                      </th>
                      <th className="w-18 border-b border-slate-200 px-2 py-2 text-center">
                        <div>Jml Bobot</div>
                        <div className="text-[10px] font-normal text-slate-500">
                          /{sheet?.rows[0]?.bobotNsTotal ?? 2}
                        </div>
                      </th>
                    </>
                  )}
                  <th
                    onClick={() => toggleSort('rerata')}
                    className="w-20 min-w-[4.75rem] cursor-pointer border-b border-slate-200 px-2 py-2 text-center hover:bg-slate-200/60"
                  >
                    <div>Rerata NS</div>
                    <div className="text-[10px] font-normal text-slate-500">
                      bobot {sheet?.classInfo.weight_rerata}
                    </div>
                  </th>
                  <th
                    onClick={() => toggleSort('sas_akhir')}
                    className="w-20 min-w-[5rem] cursor-pointer border-b border-slate-200 px-2 py-2 text-center hover:bg-slate-200/60"
                    title="Klik sel untuk isi N SAS/SAT"
                  >
                    <div>N SAS/SAT</div>
                    <div className="text-[10px] font-normal text-slate-500">
                      bobot {sheet?.classInfo.weight_sas}
                    </div>
                  </th>
                  <th
                    onClick={() => toggleSort('final')}
                    title="Klik untuk urutkan"
                    className="w-22 min-w-[5.25rem] cursor-pointer border-b border-slate-200 bg-slate-200/60 px-2.5 py-2 text-center hover:bg-slate-200"
                  >
                    Nilai Akhir
                  </th>
                  <th className="no-print border-b border-slate-200 px-2.5 py-2">Anomali</th>
                  <th className="min-w-[8rem] border-b border-slate-200 px-2.5 py-2">Catatan</th>
                  <th className="no-print w-8 border-b border-slate-200 px-2 py-2"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredRows.map((r) => {
                  const effFinal = viewMode === 'adjusted' ? r.finalAdj : r.finalRaw;
                  const isBelowKkm =
                    effFinal !== null && effFinal < (sheet?.classInfo.kkm ?? 75);
                  const isHighlighted = highlightStudentId === r.studentId;

                  const renderEditableScore = (comp: ScoreComponent, displayVal: number | null) => {
                    const cell = r.cells[comp];
                    const isEd =
                      editingCell?.studentId === r.studentId && editingCell?.component === comp;
                    const shown = viewMode === 'adjusted' ? displayVal : cell.raw;
                    const savedFlash = justSavedKey === `${r.studentId}:${comp}`;

                    return (
                      <td
                        key={comp}
                        onClick={(e) => {
                          if (isEd) return;
                          const mode = e.shiftKey ? 'override' : 'raw';
                          setEditingCell({
                            studentId: r.studentId,
                            component: comp,
                            mode,
                            value:
                              mode === 'override'
                                ? cell.manualOverride !== null
                                  ? String(cell.manualOverride)
                                  : ''
                                : cell.raw !== null
                                  ? String(cell.raw)
                                  : '',
                          });
                        }}
                        className={`h-8 w-20 min-w-[5rem] cursor-pointer px-1.5 py-1 text-center align-middle transition-colors ${
                          savedFlash
                            ? 'bg-emerald-50 ring-1 ring-inset ring-emerald-300'
                            : cell.raw === 0
                              ? 'bg-red-50 font-semibold text-red-700'
                              : cell.raw === null
                                ? 'bg-amber-50/30 text-slate-400 hover:bg-blue-50/50'
                                : 'hover:bg-blue-50/50'
                        }`}
                        title={
                          cell.isManualOverride
                            ? `Override Manual aktif (Asli: ${cell.raw ?? 'kosong'}). Shift+Klik untuk ubah/hapus override.`
                            : 'Klik edit nilai (Enter=turun, Tab=kanan) | Shift+Klik untuk Override Manual'
                        }
                      >
                        {isEd ? (
                          <input
                            autoFocus
                            type="number"
                            min={0}
                            max={100}
                            placeholder={editingCell.mode === 'override' ? 'OVR' : ''}
                            value={editingCell.value}
                            onFocus={(e) => e.currentTarget.select()}
                            onWheel={(e) => e.currentTarget.blur()}
                            onChange={(e) =>
                              setEditingCell({ ...editingCell, value: e.target.value })
                            }
                            onBlur={() => commitCellEdit()}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                commitCellEdit(e.shiftKey ? 'up' : 'down');
                              } else if (e.key === 'ArrowDown') {
                                e.preventDefault();
                                commitCellEdit('down');
                              } else if (e.key === 'ArrowUp') {
                                e.preventDefault();
                                commitCellEdit('up');
                              } else if (e.key === 'Tab') {
                                e.preventDefault();
                                commitCellEdit(e.shiftKey ? 'left' : 'right');
                              } else if (e.key === 'Escape') {
                                setErrorMsg('');
                                setEditingCell(null);
                              }
                            }}
                            className={`h-6 w-14 rounded border px-1 text-center text-xs focus:outline-none ${
                              editingCell.mode === 'override'
                                ? 'border-purple-500 bg-purple-50'
                                : 'border-blue-500 bg-white'
                            }`}
                          />
                        ) : (
                          <div className="leading-6">
                            <span
                              className={
                                cell.isManualOverride && viewMode === 'adjusted'
                                  ? 'font-bold text-purple-700'
                                  : viewMode === 'adjusted' && cell.isAdjusted
                                    ? 'font-semibold text-blue-700'
                                    : ''
                              }
                            >
                              {shown ?? '—'}
                            </span>
                            {viewMode === 'adjusted' && cell.isAdjusted && cell.raw !== null && (
                              <span className="ml-0.5 text-[10px] text-slate-400">({cell.raw})</span>
                            )}
                          </div>
                        )}
                      </td>
                    );
                  };

                  return (
                    <tr
                      key={r.studentId}
                      className={`${
                        isHighlighted
                          ? 'bg-amber-50 ring-1 ring-inset ring-amber-400'
                          : 'hover:bg-slate-50/80'
                      }`}
                    >
                      <td className="px-2.5 py-1 text-center text-slate-500">{r.noUrut}</td>
                      <td className="px-2.5 py-1 font-medium whitespace-nowrap text-slate-900">
                        {r.name}
                      </td>

                      {activeNsCols.map((cfg) =>
                        renderEditableScore(cfg.key, r.cells[cfg.key].adjusted),
                      )}

                      {showExcelCols && (
                        <>
                          <td className="px-2 py-1 text-center text-slate-600">
                            {viewMode === 'adjusted' ? (r.ptsAdj ?? '—') : (r.ptsRaw ?? '—')}
                          </td>
                          <td className="px-2 py-1 text-center text-slate-500">
                            {viewMode === 'adjusted'
                              ? (r.jumlahBobotNsAdj ?? '—')
                              : (r.jumlahBobotNsRaw ?? '—')}
                          </td>
                        </>
                      )}

                      <td className="px-2 py-1 text-center text-slate-700">
                        {viewMode === 'adjusted' ? (r.rerataAdj ?? '—') : (r.rerataRaw ?? '—')}
                      </td>

                      {renderEditableScore('sas_akhir', r.sasEffAdj)}

                      <td
                        className={`bg-slate-50 px-2.5 py-1 text-center font-bold ${
                          isBelowKkm
                            ? 'text-red-600'
                            : viewMode === 'adjusted' && r.finalIsAdjusted
                              ? 'text-blue-700'
                              : 'text-slate-900'
                        }`}
                      >
                        {effFinal ?? '—'}
                        {viewMode === 'adjusted' && r.finalIsAdjusted && r.finalRaw !== null && (
                          <span className="ml-1 text-[10px] font-normal text-slate-400">
                            ({r.finalRaw})
                          </span>
                        )}
                      </td>

                      <td className="no-print px-2.5 py-1">
                        <div className="flex flex-wrap gap-1">
                          {r.anomalies.map((a, idx) => (
                            <span
                              key={idx}
                              title={a.detail}
                              className={`inline-flex items-center gap-0.5 rounded border px-1.5 py-0.5 text-[10px] font-medium ${
                                ANOMALY_LABELS[a.type]?.color ?? 'bg-slate-100'
                              }`}
                            >
                              <AlertCircle className="h-2.5 w-2.5" />
                              {ANOMALY_LABELS[a.type]?.label ?? a.type}
                            </span>
                          ))}
                        </div>
                      </td>

                      <td
                        onClick={() =>
                          setEditingCell({
                            studentId: r.studentId,
                            component: 'notes',
                            mode: 'raw',
                            value: r.notes,
                          })
                        }
                        className="cursor-pointer px-2.5 py-1 text-slate-600 hover:bg-blue-50/40"
                      >
                        {editingCell?.studentId === r.studentId &&
                        editingCell?.component === 'notes' ? (
                          <input
                            autoFocus
                            type="text"
                            value={editingCell.value}
                            onChange={(e) =>
                              setEditingCell({ ...editingCell, value: e.target.value })
                            }
                            onBlur={() => commitCellEdit()}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                commitCellEdit();
                              }
                              if (e.key === 'Escape') setEditingCell(null);
                            }}
                            className="h-6 w-full min-w-[7rem] rounded border border-blue-500 px-1.5 text-xs focus:outline-none"
                          />
                        ) : (
                          <span className="text-[11px]">{r.notes || '—'}</span>
                        )}
                      </td>

                      <td className="no-print px-2 py-1 text-right">
                        <button
                          onClick={() => handleDeleteStudent(r.studentId, r.name)}
                          className="text-slate-400 hover:text-red-600"
                          title="Hapus siswa"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {/* Quick Add Student */}
        <div className="no-print flex items-center gap-2 border-t border-slate-200 bg-slate-50 px-3 py-2">
          <input
            type="text"
            value={newStudentName}
            onChange={(e) => setNewStudentName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') handleAddStudent();
            }}
            placeholder="Tambah siswa baru (ketik nama lalu Enter)..."
            className="w-72 rounded border border-slate-200 bg-white px-2.5 py-1 text-xs focus:border-slate-400 focus:outline-none"
          />
          <button
            onClick={handleAddStudent}
            className="inline-flex items-center gap-1 rounded bg-slate-900 px-2.5 py-1 text-xs font-medium text-white hover:bg-slate-800"
          >
            <Plus className="h-3.5 w-3.5" />
            Tambah
          </button>
        </div>
      </div>

      {/* Print Signature Footer */}
      <div className="hidden print-only mt-8 grid grid-cols-2 text-xs">
        <div>
          <div>Mengetahui,</div>
          <div>Kepala Sekolah</div>
          <div className="mt-12 font-semibold">Sutardi, S.Pd., M.Pd.</div>
          <div>NIP. 196911081995121002</div>
        </div>
        <div className="text-right">
          <div>Semarang, ....................</div>
          <div>Guru Mata Pelajaran</div>
          <div className="mt-12">........................................</div>
          <div>NIP. ...................................</div>
        </div>
      </div>
    </div>
  );
}
