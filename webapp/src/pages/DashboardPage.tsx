import { useEffect, useState } from 'react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  CartesianGrid,
  ReferenceLine,
} from 'recharts';
import {
  AlertTriangle,
  Award,
  CheckCircle2,
  FileWarning,
  TrendingDown,
  Users,
  ArrowRight,
} from 'lucide-react';
import { api, ANOMALY_LABELS } from '../api';
import type { DashboardData } from '../types';

interface Props {
  onOpenClass: (classId: number) => void;
  onJumpToStudent: (classId: number, studentId: number) => void;
  onOpenAnomalies: (type?: string) => void;
}

export function DashboardPage({ onOpenClass, onJumpToStudent, onOpenAnomalies }: Props) {
  const [data, setData] = useState<DashboardData | null>(null);
  const [viewMode, setViewMode] = useState<'adjusted' | 'raw'>('adjusted');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    api
      .getDashboard()
      .then(setData)
      .finally(() => setLoading(false));
  }, []);

  if (loading || !data) {
    return <div className="p-8 text-sm text-slate-500">Memuat dashboard nilai...</div>;
  }

  const {
    kpi,
    classes,
    anomalyByType,
    componentAverages,
    gradeComparison,
    topStudents,
    bottomStudents,
    criticalAnomalies,
  } = data;
  const dist = viewMode === 'adjusted' ? data.distributionAdj : data.distributionRaw;
  const passRate = viewMode === 'adjusted' ? (kpi.passRateAdj ?? 0) : (kpi.passRateRaw ?? 0);

  const classChartData = classes.map((c) => ({
    name: c.className,
    nilai: viewMode === 'adjusted' ? (c.avgFinalAdj ?? 0) : (c.avgFinalRaw ?? 0),
    classId: c.classId,
  }));

  const distChartData = [
    { range: '< 60', jumlah: dist.lt60 },
    { range: '60 – 74', jumlah: dist.b60_74 },
    { range: '75 – 84', jumlah: dist.b75_84 },
    { range: '85 – 100', jumlah: dist.b85_100 },
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-lg font-semibold text-slate-900">Ringkasan Nilai Semester 1</h1>
          <p className="text-xs text-slate-500">
            Statistik gabungan seluruh 492 siswa, ketuntasan KKM, komparasi tingkat, dan anomali
            prioritas.
          </p>
        </div>
        <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5 text-xs">
          <button
            onClick={() => setViewMode('adjusted')}
            className={`rounded-md px-3 py-1.5 font-medium transition ${
              viewMode === 'adjusted'
                ? 'bg-slate-900 text-white'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Setelah Penyesuaian
          </button>
          <button
            onClick={() => setViewMode('raw')}
            className={`rounded-md px-3 py-1.5 font-medium transition ${
              viewMode === 'raw' ? 'bg-slate-900 text-white' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Nilai Asli
          </button>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <div className="rounded-lg border border-slate-200 bg-white p-3.5">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Total Siswa ({kpi.totalClasses} Kelas)</span>
            <Users className="h-4 w-4 text-slate-400" />
          </div>
          <div className="mt-1 text-2xl font-bold text-slate-900">{kpi.totalStudents}</div>
          <div className="mt-0.5 text-[11px] text-slate-500">
            {kpi.totalEmptyNs1Ns3} sel NS1/SAS kosong
          </div>
        </div>

        <div className="rounded-lg border border-slate-200 bg-white p-3.5">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Rata-Rata & Median</span>
            <CheckCircle2 className="h-4 w-4 text-emerald-500" />
          </div>
          <div className="mt-1 flex items-baseline gap-2">
            <span className="text-2xl font-bold text-slate-900">
              {viewMode === 'adjusted' ? (kpi.avgFinalAdj ?? '-') : (kpi.avgFinalRaw ?? '-')}
            </span>
            <span className="text-xs text-slate-500">
              med {viewMode === 'adjusted' ? (kpi.medianAdj ?? '-') : (kpi.medianRaw ?? '-')}
            </span>
          </div>
          <div className="mt-0.5 text-[11px] text-slate-500">
            Simpangan baku (SD):{' '}
            {viewMode === 'adjusted' ? (kpi.stdDevAdj ?? '-') : (kpi.stdDevRaw ?? '-')}
          </div>
        </div>

        <div className="rounded-lg border border-slate-200 bg-white p-3.5">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Ketuntasan KKM</span>
            <Award className="h-4 w-4 text-blue-500" />
          </div>
          <div className="mt-1 text-2xl font-bold text-blue-700">{passRate}%</div>
          <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
            <div
              className="h-full rounded-full bg-blue-600 transition-all"
              style={{ width: `${Math.min(100, passRate)}%` }}
            />
          </div>
        </div>

        <div className="rounded-lg border border-slate-200 bg-white p-3.5">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Di Bawah KKM</span>
            <FileWarning className="h-4 w-4 text-orange-500" />
          </div>
          <div className="mt-1 text-2xl font-bold text-orange-600">
            {viewMode === 'adjusted' ? kpi.belowKkmAdj : kpi.belowKkmRaw}
          </div>
          <div className="mt-0.5 text-[11px] text-slate-500">
            Asli: {kpi.belowKkmRaw} siswa
          </div>
        </div>

        <button
          onClick={() => onOpenAnomalies()}
          className="rounded-lg border border-amber-200 bg-amber-50/60 p-3.5 text-left transition hover:bg-amber-50"
        >
          <div className="flex items-center justify-between text-xs text-amber-800">
            <span>Total Anomali</span>
            <AlertTriangle className="h-4 w-4 text-amber-600" />
          </div>
          <div className="mt-1 text-2xl font-bold text-amber-900">{kpi.totalAnomalies}</div>
          <div className="mt-0.5 text-[11px] text-amber-700 underline">
            Lihat daftar lengkap →
          </div>
        </button>
      </div>

      {/* Tingkat Comparison & Component Averages */}
      <div className="grid gap-3 lg:grid-cols-2">
        <div className="rounded-lg border border-slate-200 bg-white p-3.5">
          <div className="mb-2 text-xs font-semibold text-slate-700">Perbandingan Kelas X vs XI</div>
          <div className="grid grid-cols-2 gap-2.5">
            {gradeComparison.map((g) => (
              <div key={g.gradeLevel} className="rounded-md border border-slate-100 bg-slate-50 p-2.5 text-xs">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-slate-900">Kelas {g.gradeLevel}</span>
                  <span className="text-slate-500">{g.studentCount} siswa</span>
                </div>
                <div className="mt-1.5 flex items-baseline justify-between">
                  <span className="text-slate-600">Rata-rata:</span>
                  <span className="text-sm font-bold text-slate-900">
                    {viewMode === 'adjusted' ? (g.avgAdj ?? '-') : (g.avgRaw ?? '-')}
                  </span>
                </div>
                <div className="flex items-baseline justify-between">
                  <span className="text-slate-600">Tuntas KKM:</span>
                  <span className="font-semibold text-blue-700">
                    {viewMode === 'adjusted' ? (g.passRateAdj ?? 0) : (g.passRateRaw ?? 0)}%
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="rounded-lg border border-slate-200 bg-white p-3.5">
          <div className="mb-2 text-xs font-semibold text-slate-700">
            Rata-Rata Nasional/Sekolah per Komponen (Nilai Asli)
          </div>
          <div className="grid grid-cols-3 gap-2 text-center text-xs sm:grid-cols-6">
            {[
              ['NS1 (Pra)', componentAverages.ns1],
              ['NS2 (Cat)', componentAverages.ns2],
              ['NS3', componentAverages.ns3],
              ['Rapor PTS', componentAverages.pts],
              ['Rerata NS', componentAverages.rerata],
              ['N SAS/SAT', componentAverages.sas_akhir],
            ].map(([label, val]) => (
              <div key={String(label)} className="rounded-md border border-slate-100 bg-slate-50 p-2">
                <div className="text-[10px] text-slate-500">{label}</div>
                <div className="mt-1 text-sm font-bold text-slate-900">{val ?? '—'}</div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Anomaly quick pills */}
      <div className="flex flex-wrap items-center gap-2 rounded-lg border border-slate-200 bg-white p-3">
        <span className="text-xs font-medium text-slate-600">Filter Cepat Anomali:</span>
        {Object.entries(ANOMALY_LABELS).map(([key, meta]) => {
          const count = anomalyByType[key] ?? 0;
          if (count === 0) return null;
          return (
            <button
              key={key}
              onClick={() => onOpenAnomalies(key)}
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium transition hover:opacity-80 ${meta.color}`}
            >
              <span>{meta.label}</span>
              <span className="font-bold">{count}</span>
            </button>
          );
        })}
      </div>

      {/* Charts */}
      <div className="grid gap-4 lg:grid-cols-3">
        <div className="rounded-lg border border-slate-200 bg-white p-4 lg:col-span-2">
          <h2 className="mb-3 text-sm font-semibold text-slate-800">
            Rata-Rata Nilai Akhir per Kelas ({viewMode === 'adjusted' ? 'Disesuaikan' : 'Asli'})
          </h2>
          <div className="h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={classChartData} margin={{ top: 5, right: 10, left: -15, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                <YAxis domain={[0, 100]} tick={{ fontSize: 11 }} />
                <Tooltip />
                <ReferenceLine y={75} stroke="#ef4444" strokeDasharray="4 4" label={{ value: 'KKM 75', fontSize: 10, fill: '#ef4444' }} />
                <Bar dataKey="nilai" fill="#0f172a" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <h2 className="mb-3 text-sm font-semibold text-slate-800">Sebaran Nilai Akhir</h2>
          <div className="h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={distChartData} margin={{ top: 5, right: 10, left: -15, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="range" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip />
                <Bar dataKey="jumlah" fill="#2563eb" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Actionable Highlights: Perlu Perhatian + Top/Bottom */}
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <div className="mb-2 flex items-center justify-between">
            <h2 className="flex items-center gap-1.5 text-sm font-semibold text-slate-800">
              <AlertTriangle className="h-4 w-4 text-rose-600" />
              Perlu Perhatian Segera (Prioritas Tinggi)
            </h2>
            <button
              onClick={() => onOpenAnomalies('zero_score')}
              className="text-xs text-blue-600 hover:underline"
            >
              Semua anomali →
            </button>
          </div>
          <div className="max-h-60 divide-y divide-slate-100 overflow-auto text-xs">
            {criticalAnomalies.length === 0 ? (
              <div className="py-4 text-slate-400">Tidak ada anomali prioritas tinggi.</div>
            ) : (
              criticalAnomalies.map((a) => (
                <div key={a.id} className="flex items-center justify-between gap-2 py-2">
                  <div>
                    <span className="font-semibold text-slate-900">{a.className}</span> ·{' '}
                    <span className="font-medium text-slate-800">{a.studentName}</span>
                    <div className="text-[11px] text-rose-700">{a.detail}</div>
                  </div>
                  <button
                    onClick={() => onJumpToStudent(a.classId, a.studentId)}
                    className="inline-flex shrink-0 items-center gap-1 rounded border border-slate-200 px-2 py-1 text-[11px] hover:bg-slate-50"
                  >
                    Cek <ArrowRight className="h-3 w-3" />
                  </button>
                </div>
              ))
            )}
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div className="rounded-lg border border-slate-200 bg-white p-4">
            <h2 className="mb-2 flex items-center gap-1.5 text-sm font-semibold text-emerald-800">
              <Award className="h-4 w-4 text-emerald-600" />
              Top 5 Nilai Tertinggi
            </h2>
            <div className="divide-y divide-slate-100 text-xs">
              {topStudents.map((s, idx) => (
                <div
                  key={s.studentId}
                  onClick={() => onJumpToStudent(s.classId, s.studentId)}
                  className="flex cursor-pointer items-center justify-between py-1.5 hover:bg-slate-50"
                >
                  <div className="truncate pr-2">
                    <span className="text-slate-400">{idx + 1}. </span>
                    <span className="font-medium text-slate-800">{s.studentName}</span>
                    <div className="text-[10px] text-slate-500">{s.className}</div>
                  </div>
                  <span className="font-bold text-emerald-700">
                    {viewMode === 'adjusted' ? s.finalAdj : s.finalRaw}
                  </span>
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-lg border border-slate-200 bg-white p-4">
            <h2 className="mb-2 flex items-center gap-1.5 text-sm font-semibold text-orange-800">
              <TrendingDown className="h-4 w-4 text-orange-600" />
              5 Nilai Terendah
            </h2>
            <div className="divide-y divide-slate-100 text-xs">
              {bottomStudents.map((s, idx) => (
                <div
                  key={s.studentId}
                  onClick={() => onJumpToStudent(s.classId, s.studentId)}
                  className="flex cursor-pointer items-center justify-between py-1.5 hover:bg-slate-50"
                >
                  <div className="truncate pr-2">
                    <span className="text-slate-400">{idx + 1}. </span>
                    <span className="font-medium text-slate-800">{s.studentName}</span>
                    <div className="text-[10px] text-slate-500">{s.className}</div>
                  </div>
                  <span className="font-bold text-orange-700">
                    {viewMode === 'adjusted' ? s.finalAdj : s.finalRaw}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Class Summary Table */}
      <div className="overflow-hidden rounded-lg border border-slate-200 bg-white">
        <div className="border-b border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-800">
          Status Kelengkapan & Nilai per Kelas (klik baris untuk buka Orek-Orekan)
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-slate-600">
              <tr>
                <th className="px-3 py-2 font-medium">Kelas</th>
                <th className="px-3 py-2 font-medium text-right">Siswa</th>
                <th className="px-3 py-2 font-medium text-right">NS1</th>
                <th className="px-3 py-2 font-medium text-right">NS2</th>
                <th className="px-3 py-2 font-medium text-right">NS3</th>
                <th className="px-3 py-2 font-medium text-right">N SAS</th>
                <th className="px-3 py-2 font-medium text-right">Min–Max</th>
                <th className="px-3 py-2 font-medium text-right">Rata2</th>
                <th className="px-3 py-2 font-medium text-right">Med</th>
                <th className="px-3 py-2 font-medium text-right">Tuntas</th>
                <th className="px-3 py-2 font-medium text-right">Anomali</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {classes.map((c) => {
                const avg = viewMode === 'adjusted' ? c.avgFinalAdj : c.avgFinalRaw;
                const med = viewMode === 'adjusted' ? c.medianAdj : c.medianRaw;
                const min = viewMode === 'adjusted' ? c.minFinalAdj : c.minFinalRaw;
                const max = viewMode === 'adjusted' ? c.maxFinalAdj : c.maxFinalRaw;
                const pass = viewMode === 'adjusted' ? c.passRateAdj : c.passRateRaw;

                return (
                  <tr
                    key={c.classId}
                    onClick={() => onOpenClass(c.classId)}
                    className="cursor-pointer transition hover:bg-slate-50"
                  >
                    <td className="px-3 py-2 font-semibold text-slate-900">{c.className}</td>
                    <td className="px-3 py-2 text-right">{c.studentCount}</td>
                    <td className="px-3 py-2 text-right">
                      <span
                        className={
                          c.filledCounts.ns1 < c.studentCount
                            ? 'font-medium text-amber-700'
                            : 'text-slate-700'
                        }
                      >
                        {c.filledCounts.ns1}/{c.studentCount}
                      </span>
                    </td>
                    <td className="px-3 py-2 text-right text-slate-500">
                      {c.filledCounts.ns2}/{c.studentCount}
                    </td>
                    <td className="px-3 py-2 text-right text-slate-400">
                      {c.filledCounts.ns3}/{c.studentCount}
                    </td>
                    <td className="px-3 py-2 text-right">
                      <span
                        className={
                          c.filledCounts.sas_akhir < c.studentCount
                            ? 'font-medium text-rose-700'
                            : 'text-slate-700'
                        }
                      >
                        {c.filledCounts.sas_akhir}/{c.studentCount}
                      </span>
                    </td>
                    <td className="px-3 py-2 text-right text-slate-600">
                      {min ?? '-'}–{max ?? '-'}
                    </td>
                    <td className="px-3 py-2 text-right font-semibold text-slate-900">
                      {avg ?? '-'}
                    </td>
                    <td className="px-3 py-2 text-right text-slate-600">{med ?? '-'}</td>
                    <td className="px-3 py-2 text-right">
                      <span
                        className={
                          (pass ?? 0) < 75 ? 'font-semibold text-orange-600' : 'text-emerald-700 font-semibold'
                        }
                      >
                        {pass !== null ? `${pass}%` : '-'}
                      </span>
                    </td>
                    <td className="px-3 py-2 text-right">
                      {c.anomalyCount > 0 ? (
                        <span className="inline-block rounded bg-amber-100 px-1.5 py-0.5 font-medium text-amber-800">
                          {c.anomalyCount}
                        </span>
                      ) : (
                        <span className="text-slate-400">0</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
