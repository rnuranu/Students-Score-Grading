import { useEffect, useState } from 'react';
import { Check, CheckSquare, Sparkles, Square } from 'lucide-react';
import { api } from '../api';
import type {
  ClassRecord,
  RekapNoteCriteria,
  RekapNotePreviewResponse,
} from '../types';

interface Props {
  classes: ClassRecord[];
  onDataChanged: () => void;
}

const DEFAULT_CRITERIA: RekapNoteCriteria = {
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

export function RekapNotePage({ classes, onDataChanged }: Props) {
  const [criteria, setCriteria] = useState<RekapNoteCriteria>(DEFAULT_CRITERIA);
  const [loaded, setLoaded] = useState(false);
  const [preview, setPreview] = useState<RekapNotePreviewResponse | null>(null);
  const [classFilter, setClassFilter] = useState<string>('');
  const [categoryFilter, setCategoryFilter] = useState<string>('');
  const [applying, setApplying] = useState(false);
  const [statusMsg, setStatusMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    api
      .getRekapCriteria()
      .then((saved) => setCriteria(saved))
      .finally(() => setLoaded(true));
  }, []);

  useEffect(() => {
    if (!loaded) return;
    setErrorMsg('');
    api
      .previewRekapNote(criteria)
      .then(setPreview)
      .catch((err) => setErrorMsg((err as Error).message));
  }, [criteria, loaded]);

  const applyPreset = (type: 'murni' | 'kkm') => {
    if (type === 'murni') {
      setCriteria((prev) => ({
        ...prev,
        score0Bab: 0,
        score1Bab: 30,
        score2Bab: 60,
        score3Bab: 80,
        okeBonus: 10,
        greenBlockScore: 98,
        useDadakanOverride: true,
        dadakanScore: 75,
      }));
    } else {
      setCriteria((prev) => ({
        ...prev,
        score0Bab: 0,
        score1Bab: 72,
        score2Bab: 78,
        score3Bab: 85,
        okeBonus: 5,
        greenBlockScore: 96,
        useDadakanOverride: true,
        dadakanScore: 78,
      }));
    }
  };

  const handleApply = async () => {
    setApplying(true);
    setStatusMsg('');
    setErrorMsg('');
    try {
      const res = await api.applyRekapNote(criteria);
      const excelInfo = criteria.syncToOrek2anExcel
        ? ` | File Excel Orek2an diperbarui (${res.updatedCells} sel NS2).`
        : '';
      setStatusMsg(
        `Berhasil diterapkan ke NS2: ${res.updatedInDb} siswa diperbarui, ${res.createdInDb} siswa ditambahkan${excelInfo}`,
      );
      onDataChanged();
    } catch (err) {
      setErrorMsg((err as Error).message);
    } finally {
      setApplying(false);
    }
  };

  const filteredRows = (preview?.rows ?? []).filter((r) => {
    if (classFilter && r.className !== classFilter) return false;
    if (categoryFilter && r.category !== categoryFilter) return false;
    return true;
  });

  const renderCheck = (checked: boolean) =>
    checked ? (
      <CheckSquare className="mx-auto h-3.5 w-3.5 text-emerald-600" />
    ) : (
      <Square className="mx-auto h-3.5 w-3.5 text-slate-300" />
    );

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-lg font-semibold text-slate-900">
          Konversi REKAP NOTE 26_27.xlsx → Nilai NS2 (Catatan)
        </h1>
        <p className="text-xs text-slate-500">
          Mengubah centang BAB 1–3, centang OKE, blok hijau di kolom K, dan catatan guru menjadi
          nilai angka NS2 secara otomatis.
        </p>
      </div>

      <div className="grid gap-4 lg:grid-cols-5">
        {/* Left: Criteria Config */}
        <div className="space-y-3 rounded-lg border border-slate-200 bg-white p-4 text-xs lg:col-span-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-semibold text-slate-800">Kriteria Nilai Catatan</span>
            <div className="flex gap-1">
              <button
                onClick={() => applyPreset('murni')}
                className="rounded border border-slate-300 bg-slate-100 px-2 py-0.5 text-[11px] font-medium hover:bg-slate-200"
              >
                Skala 0–100
              </button>
              <button
                onClick={() => applyPreset('kkm')}
                className="rounded border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] hover:bg-slate-100"
              >
                Ramah KKM
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <label className="block">
              <span className="text-slate-600">0 BAB (Belum Kumpul)</span>
              <input
                type="number"
                value={criteria.score0Bab}
                onChange={(e) => setCriteria({ ...criteria, score0Bab: Number(e.target.value) })}
                className="mt-1 w-full rounded border border-slate-300 px-2 py-1.5 font-semibold"
              />
            </label>
            <label className="block">
              <span className="text-slate-600">1 BAB Tercentang</span>
              <input
                type="number"
                value={criteria.score1Bab}
                onChange={(e) => setCriteria({ ...criteria, score1Bab: Number(e.target.value) })}
                className="mt-1 w-full rounded border border-slate-300 px-2 py-1.5 font-semibold"
              />
            </label>
            <label className="block">
              <span className="text-slate-600">2 BAB Tercentang</span>
              <input
                type="number"
                value={criteria.score2Bab}
                onChange={(e) => setCriteria({ ...criteria, score2Bab: Number(e.target.value) })}
                className="mt-1 w-full rounded border border-slate-300 px-2 py-1.5 font-semibold"
              />
            </label>
            <label className="block">
              <span className="text-slate-600">3 BAB (Lengkap)</span>
              <input
                type="number"
                value={criteria.score3Bab}
                onChange={(e) => setCriteria({ ...criteria, score3Bab: Number(e.target.value) })}
                className="mt-1 w-full rounded border border-slate-300 px-2 py-1.5 font-semibold"
              />
            </label>
            <label className="block">
              <span className="text-slate-600">Bonus Centang OKE (+)</span>
              <input
                type="number"
                value={criteria.okeBonus}
                onChange={(e) => setCriteria({ ...criteria, okeBonus: Number(e.target.value) })}
                className="mt-1 w-full rounded border border-slate-300 px-2 py-1.5 font-semibold text-blue-700"
              />
              <span className="mt-0.5 block text-[10px] text-slate-400">
                3 BAB + OKE = {Math.min(100, criteria.score3Bab + criteria.okeBonus)}
              </span>
            </label>
            <label className="block">
              <span className="text-emerald-700 font-medium">Blok Hijau (Bagus)</span>
              <input
                type="number"
                value={criteria.greenBlockScore}
                onChange={(e) =>
                  setCriteria({ ...criteria, greenBlockScore: Number(e.target.value) })
                }
                className="mt-1 w-full rounded border border-emerald-400 bg-emerald-50 px-2 py-1.5 font-bold text-emerald-800"
              />
              <span className="mt-0.5 block text-[10px] text-emerald-700">
                Sel hijau setelah centang
              </span>
            </label>
          </div>

          <div className="rounded border border-slate-200 bg-slate-50 p-2.5 space-y-1.5">
            <label className="flex items-center justify-between gap-2">
              <span className="flex items-center gap-1.5 font-medium text-slate-700">
                <input
                  type="checkbox"
                  checked={criteria.useDadakanOverride}
                  onChange={(e) =>
                    setCriteria({ ...criteria, useDadakanOverride: e.target.checked })
                  }
                />
                Nilai khusus catatan &quot;lengap tapi ddkn&quot;
              </span>
              <input
                type="number"
                disabled={!criteria.useDadakanOverride}
                value={criteria.dadakanScore}
                onChange={(e) => setCriteria({ ...criteria, dadakanScore: Number(e.target.value) })}
                className="w-16 rounded border border-slate-300 bg-white px-2 py-1 text-right font-semibold disabled:opacity-50"
              />
            </label>
            <p className="text-[11px] text-slate-500">
              Ada 10 siswa dengan catatan <code>lengap tapi ddkn</code> (termasuk 3 siswa di X-1
              yang kotak BAB-nya belum tercentang).
            </p>
          </div>

          <div className="space-y-1.5 pt-1">
            <label className="flex items-center gap-2 text-slate-700">
              <input
                type="checkbox"
                checked={criteria.copyTeacherNotes}
                onChange={(e) => setCriteria({ ...criteria, copyTeacherNotes: e.target.checked })}
              />
              <span>Salin catatan kolom K & penanda Blok Hijau ke Catatan siswa</span>
            </label>
            <label className="flex items-center gap-2 text-slate-700">
              <input
                type="checkbox"
                checked={criteria.addMissingStudents}
                onChange={(e) =>
                  setCriteria({ ...criteria, addMissingStudents: e.target.checked })
                }
              />
              <span>Tambahkan siswa REKAP NOTE yang belum ada di kelas (1 siswa XI-11)</span>
            </label>
            <label className="flex items-center gap-2 font-medium text-slate-900">
              <input
                type="checkbox"
                checked={criteria.syncToOrek2anExcel}
                onChange={(e) =>
                  setCriteria({ ...criteria, syncToOrek2anExcel: e.target.checked })
                }
              />
              <span>Update juga kolom NS2 di file Excel Orek2an nilai-S1-2627.xlsx</span>
            </label>
          </div>

          <button
            onClick={handleApply}
            disabled={applying}
            className="flex w-full items-center justify-center gap-1.5 rounded-md bg-slate-900 px-4 py-2 font-medium text-white hover:bg-slate-800 disabled:opacity-50"
          >
            <Check className="h-4 w-4" />
            {applying
              ? 'Menerapkan...'
              : criteria.syncToOrek2anExcel
                ? 'Terapkan ke NS2 & Update Excel Orek2an'
                : 'Terapkan ke NS2 Web App'}
          </button>

          {statusMsg && (
            <div className="rounded border border-emerald-200 bg-emerald-50 p-2.5 font-medium text-emerald-800">
              {statusMsg}
            </div>
          )}
          {errorMsg && (
            <div className="rounded border border-red-200 bg-red-50 p-2.5 text-red-700">
              {errorMsg}
            </div>
          )}
        </div>

        {/* Right: Summary & Live Preview Table */}
        <div className="space-y-3 rounded-lg border border-slate-200 bg-white p-4 lg:col-span-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-slate-800">
                Live Preview Hasil Konversi ({preview?.summary.totalRows ?? 0} Siswa)
              </h2>
              <p className="text-xs text-slate-500">
                Rata-rata NS2: <strong>{preview?.summary.avgScore ?? '-'}</strong> · Blok Hijau:{' '}
                <strong className="text-emerald-700">{preview?.summary.greenCount ?? 0}</strong> ·
                OKE: <strong>{preview?.summary.okeCount ?? 0}</strong> · Nilai 0:{' '}
                <strong className="text-red-600">{preview?.summary.zeroCount ?? 0}</strong>
              </p>
            </div>

            <select
              value={classFilter}
              onChange={(e) => setClassFilter(e.target.value)}
              className="rounded border border-slate-200 bg-white px-2.5 py-1 text-xs"
            >
              <option value="">Semua Kelas</option>
              {classes.map((c) => (
                <option key={c.id} value={c.name}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>

          {/* Category filter pills */}
          {preview && (
            <div className="flex flex-wrap gap-1.5">
              <button
                onClick={() => setCategoryFilter('')}
                className={`rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${
                  !categoryFilter
                    ? 'border-slate-900 bg-slate-900 text-white'
                    : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                }`}
              >
                Semua ({preview.summary.totalRows})
              </button>
              {Object.entries(preview.summary.countsByCategory).map(([cat, cnt]) => {
                const isGreen = cat.includes('Hijau');
                const active = categoryFilter === cat;
                return (
                  <button
                    key={cat}
                    onClick={() => setCategoryFilter(active ? '' : cat)}
                    className={`rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${
                      active
                        ? 'border-blue-600 bg-blue-600 text-white'
                        : isGreen
                          ? 'border-emerald-300 bg-emerald-100 text-emerald-900'
                          : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    {cat} ({cnt})
                  </button>
                );
              })}
            </div>
          )}

          <div className="max-h-[460px] overflow-auto rounded border border-slate-200">
            <table className="w-full text-left text-xs">
              <thead className="sticky top-0 bg-slate-50 text-slate-600">
                <tr>
                  <th className="px-2.5 py-2 font-medium">Kelas</th>
                  <th className="px-2.5 py-2 font-medium">Nama Siswa</th>
                  <th className="px-1.5 py-2 text-center font-medium">B1</th>
                  <th className="px-1.5 py-2 text-center font-medium">B2</th>
                  <th className="px-1.5 py-2 text-center font-medium">B3</th>
                  <th className="px-1.5 py-2 text-center font-medium">OKE</th>
                  <th className="px-2.5 py-2 font-medium">Status / Catatan K</th>
                  <th className="px-2.5 py-2 text-right font-medium">Nilai NS2</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredRows.slice(0, 200).map((r, idx) => (
                  <tr
                    key={`${r.className}-${r.noUrut}-${idx}`}
                    className={r.hasGreenBlock ? 'bg-emerald-50/70' : 'hover:bg-slate-50'}
                  >
                    <td className="px-2.5 py-1.5 font-semibold text-slate-800">{r.className}</td>
                    <td className="px-2.5 py-1.5 text-slate-800">
                      {r.name}
                      {r.action === 'create' && (
                        <span className="ml-1.5 rounded bg-blue-100 px-1.5 py-0.5 text-[10px] font-medium text-blue-800">
                          Baru
                        </span>
                      )}
                    </td>
                    <td className="px-1.5 py-1.5 text-center">{renderCheck(r.bab1)}</td>
                    <td className="px-1.5 py-1.5 text-center">{renderCheck(r.bab2)}</td>
                    <td className="px-1.5 py-1.5 text-center">{renderCheck(r.bab3)}</td>
                    <td className="px-1.5 py-1.5 text-center">{renderCheck(r.oke)}</td>
                    <td className="px-2.5 py-1.5">
                      <div className="flex flex-wrap items-center gap-1">
                        {r.hasGreenBlock && (
                          <span className="inline-flex items-center gap-0.5 rounded bg-emerald-600 px-1.5 py-0.5 text-[10px] font-semibold text-white">
                            <Sparkles className="h-2.5 w-2.5" />
                            Blok Hijau
                          </span>
                        )}
                        <span className="text-[11px] text-slate-600">
                          {r.teacherNote || r.category}
                        </span>
                      </div>
                    </td>
                    <td
                      className={`px-2.5 py-1.5 text-right font-bold ${
                        r.hasGreenBlock
                          ? 'text-emerald-700'
                          : r.score === 0
                            ? 'text-red-600'
                            : 'text-slate-900'
                      }`}
                    >
                      {r.score}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {filteredRows.length > 200 && (
            <div className="text-[11px] text-slate-400">
              Menampilkan 200 dari {filteredRows.length} siswa (gunakan filter kelas/kategori di
              atas untuk mempersempit).
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
