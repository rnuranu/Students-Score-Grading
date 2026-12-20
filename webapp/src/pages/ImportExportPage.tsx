import { useEffect, useState } from 'react';
import { Download, RefreshCw, Upload } from 'lucide-react';
import { api } from '../api';
import type { ClassRecord, ScoreComponent } from '../types';

interface Props {
  classes: ClassRecord[];
  onDataChanged: () => void;
}

export function ImportExportPage({ classes, onDataChanged }: Props) {
  const [syncMsg, setSyncMsg] = useState('');
  const [syncing, setSyncing] = useState(false);

  // Upload export state
  const [uploadClassId, setUploadClassId] = useState<number>(classes[0]?.id ?? 0);
  useEffect(() => {
    if (!uploadClassId && classes.length > 0) {
      setUploadClassId(classes[0].id);
    }
  }, [classes, uploadClassId]);
  const [uploadComponent, setUploadComponent] = useState<ScoreComponent>('ns1');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewData, setPreviewData] = useState<
    Awaited<ReturnType<typeof api.uploadExportFile>> | null
  >(null);
  const [uploadError, setUploadError] = useState('');
  const [uploadSuccess, setUploadSuccess] = useState('');

  // Export state
  const [exportClassId, setExportClassId] = useState<string>('');
  const [exportMode, setExportMode] = useState<'adjusted' | 'raw' | 'both'>('adjusted');

  const handleSyncWorkspace = async () => {
    setSyncing(true);
    setSyncMsg('');
    try {
      const res = await api.importWorkspace();
      setSyncMsg(
        `Berhasil sinkronisasi: ${res.classesImported} kelas, ${res.studentsImported} siswa, ${res.scoresImported} nilai.`,
      );
      onDataChanged();
    } catch (err) {
      setSyncMsg(`Gagal: ${(err as Error).message}`);
    } finally {
      setSyncing(false);
    }
  };

  const handlePreviewUpload = async (file: File) => {
    setSelectedFile(file);
    setUploadError('');
    setUploadSuccess('');
    setPreviewData(null);
    const cid = uploadClassId || classes[0]?.id;
    if (!cid) return;
    try {
      const res = await api.uploadExportFile(file, cid, uploadComponent, true);
      setPreviewData(res);
    } catch (err) {
      setUploadError((err as Error).message);
    }
  };

  const handleConfirmUpload = async () => {
    if (!selectedFile) return;
    const cid = uploadClassId || classes[0]?.id;
    if (!cid) return;
    setUploadError('');
    try {
      const res = await api.uploadExportFile(selectedFile, cid, uploadComponent, false);
      setUploadSuccess(
        `Selesai! ${res.updatedCount} nilai siswa diperbarui, ${res.createdCount} siswa baru ditambahkan.`,
      );
      setPreviewData(null);
      setSelectedFile(null);
      onDataChanged();
    } catch (err) {
      setUploadError((err as Error).message);
    }
  };

  const downloadUrl = (fmt: 'xlsx' | 'csv') => {
    const q = new URLSearchParams();
    if (exportClassId) q.set('classId', exportClassId);
    q.set('mode', exportMode);
    return `/api/export/${fmt}?${q.toString()}`;
  };

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-lg font-semibold text-slate-900">Import & Export Excel</h1>
        <p className="text-xs text-slate-500">
          Impor file hasil ulangan baru/susulan atau ekspor rekap nilai ke Excel/CSV.
        </p>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        {/* Import Panel */}
        <div className="space-y-4 rounded-lg border border-slate-200 bg-white p-4 text-xs">
          <div>
            <h2 className="text-sm font-semibold text-slate-800">1. Sinkronisasi Orek2an Workspace</h2>
            <p className="mt-0.5 text-slate-500">
              Baca ulang data dari <code>Orek2an nilai-S1-2627.xlsx</code> tanpa mengubah file
              Excel asli.
            </p>
            <button
              onClick={handleSyncWorkspace}
              disabled={syncing}
              className="mt-2.5 inline-flex items-center gap-1.5 rounded-md bg-slate-900 px-3 py-1.5 font-medium text-white hover:bg-slate-800 disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${syncing ? 'animate-spin' : ''}`} />
              {syncing ? 'Mengimpor...' : 'Import Ulang Orek2an'}
            </button>
            {syncMsg && <div className="mt-2 font-medium text-emerald-700">{syncMsg}</div>}
          </div>

          <hr className="border-slate-200" />

          <div className="space-y-2.5">
            <h2 className="text-sm font-semibold text-slate-800">
              2. Upload File Export Hasil Ulangan / Susulan (.xlsx)
            </h2>
            <div className="grid grid-cols-2 gap-2">
              <label className="block">
                <span className="text-slate-600">Kelas Tujuan</span>
                <select
                  value={uploadClassId || classes[0]?.id || ''}
                  onChange={(e) => setUploadClassId(Number(e.target.value))}
                  className="mt-1 w-full rounded border border-slate-300 bg-white px-2 py-1.5"
                >
                  {classes.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </label>

              <label className="block">
                <span className="text-slate-600">Masuk ke Kolom</span>
                <select
                  value={uploadComponent}
                  onChange={(e) => setUploadComponent(e.target.value as ScoreComponent)}
                  className="mt-1 w-full rounded border border-slate-300 bg-white px-2 py-1.5"
                >
                  <option value="ns1">NS1 (Pra-ASAS)</option>
                  <option value="ns2">NS2 (Catatan)</option>
                  <option value="sas_akhir">N SAS/SAT (SAS)</option>
                  <option value="ns3">NS3</option>
                  <option value="ns4">NS4</option>
                  <option value="ns5">NS5</option>
                </select>
              </label>
            </div>

            <label className="flex cursor-pointer flex-col items-center justify-center rounded-lg border-2 border-dashed border-slate-300 bg-slate-50 p-5 text-center hover:border-slate-400">
              <Upload className="mb-1.5 h-5 w-5 text-slate-400" />
              <span className="font-medium text-slate-700">
                {selectedFile ? selectedFile.name : 'Klik untuk pilih file .xlsx export ulangan'}
              </span>
              <span className="mt-0.5 text-[11px] text-slate-400">
                Nama siswa akan dicocokkan otomatis dengan daftar kelas
              </span>
              <input
                type="file"
                accept=".xlsx,.xls"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) handlePreviewUpload(f);
                }}
              />
            </label>

            {uploadError && (
              <div className="rounded border border-red-200 bg-red-50 p-2.5 text-red-700">
                {uploadError}
              </div>
            )}
            {uploadSuccess && (
              <div className="rounded border border-emerald-200 bg-emerald-50 p-2.5 text-emerald-700">
                {uploadSuccess}
              </div>
            )}

            {previewData && (
              <div className="space-y-2 rounded border border-slate-200 p-3">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-slate-800">
                    Preview: {previewData.updatedCount} cocok, {previewData.createdCount} siswa baru
                  </span>
                  <button
                    onClick={handleConfirmUpload}
                    className="rounded bg-blue-600 px-3 py-1 font-medium text-white hover:bg-blue-700"
                  >
                    Konfirmasi Import
                  </button>
                </div>
                <div className="max-h-40 overflow-auto">
                  <table className="w-full text-[11px]">
                    <thead className="bg-slate-50 text-slate-600">
                      <tr>
                        <th className="px-2 py-1 text-left">Nama di File</th>
                        <th className="px-2 py-1 text-right">Skor</th>
                        <th className="px-2 py-1 text-right">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {previewData.preview.slice(0, 40).map((p, idx) => (
                        <tr key={idx}>
                          <td className="px-2 py-1">{p.name}</td>
                          <td className="px-2 py-1 text-right font-medium">{p.score ?? '—'}</td>
                          <td className="px-2 py-1 text-right text-slate-500">{p.action}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Export Panel */}
        <div className="space-y-4 rounded-lg border border-slate-200 bg-white p-4 text-xs">
          <h2 className="text-sm font-semibold text-slate-800">Export Rekap Nilai</h2>

          <div className="grid grid-cols-2 gap-2.5">
            <label className="block">
              <span className="text-slate-600">Pilih Kelas</span>
              <select
                value={exportClassId}
                onChange={(e) => setExportClassId(e.target.value)}
                className="mt-1 w-full rounded border border-slate-300 bg-white px-2 py-1.5"
              >
                <option value="">Semua Kelas (Multi-Sheet XLSX)</option>
                {classes.map((c) => (
                  <option key={c.id} value={String(c.id)}>
                    {c.name}
                  </option>
                ))}
              </select>
            </label>

            <label className="block">
              <span className="text-slate-600">Mode Nilai</span>
              <select
                value={exportMode}
                onChange={(e) => setExportMode(e.target.value as typeof exportMode)}
                className="mt-1 w-full rounded border border-slate-300 bg-white px-2 py-1.5"
              >
                <option value="adjusted">Nilai Setelah Penyesuaian</option>
                <option value="raw">Nilai Asli</option>
                <option value="both">Komparasi (Asli & Disesuaikan)</option>
              </select>
            </label>
          </div>

          <div className="flex flex-wrap gap-2">
            <a
              href={downloadUrl('xlsx')}
              className="inline-flex items-center gap-1.5 rounded-md bg-emerald-600 px-4 py-2 font-medium text-white hover:bg-emerald-700"
            >
              <Download className="h-4 w-4" />
              Unduh Excel (.xlsx)
            </a>
            {exportClassId && (
              <a
                href={downloadUrl('csv')}
                className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-4 py-2 font-medium text-slate-700 hover:bg-slate-50"
              >
                <Download className="h-4 w-4" />
                Unduh CSV
              </a>
            )}
          </div>

          <div className="rounded-md border border-slate-200 bg-slate-50 p-3 text-slate-600">
            <div className="font-semibold text-slate-800">Catatan Modul e-Rapor</div>
            <p className="mt-1 leading-relaxed">
              Struktur exporter sudah dibuat modular di <code>server/exporters/</code>. Nanti saat
              template format e-Rapor sudah tersedia, tinggal ditambahkan satu modul formatter
              tanpa mengubah database maupun perhitungan nilai.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
