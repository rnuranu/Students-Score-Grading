import { useEffect, useState } from 'react';
import { ArrowRight } from 'lucide-react';
import { api, ANOMALY_LABELS } from '../api';
import type { AnomalyItem, ClassRecord } from '../types';

interface Props {
  classes: ClassRecord[];
  initialTypeFilter?: string | null;
  onJumpToStudent: (classId: number, studentId: number) => void;
}

export function AnomaliesPage({ classes, initialTypeFilter, onJumpToStudent }: Props) {
  const [items, setItems] = useState<AnomalyItem[]>([]);
  const [countsByType, setCountsByType] = useState<Record<string, number>>({});
  const [classId, setClassId] = useState<number | null>(null);
  const [typeFilter, setTypeFilter] = useState<string | null>(initialTypeFilter ?? null);
  const [gapThreshold, setGapThreshold] = useState(30);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setTypeFilter(initialTypeFilter ?? null);
  }, [initialTypeFilter]);

  useEffect(() => {
    setLoading(true);
    api
      .getAnomalies({ classId, type: typeFilter, gapThreshold })
      .then((res) => {
        setItems(res.items);
        setCountsByType(res.countsByType);
      })
      .finally(() => setLoading(false));
  }, [classId, typeFilter, gapThreshold]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-lg font-semibold text-slate-900">Deteksi Anomali Nilai</h1>
          <p className="text-xs text-slate-500">
            Menemukan nilai 0, siswa yang hanya ikut 1 ujian, selisih ekstrem Pra-ASAS vs SAS, dan
            nilai di bawah KKM.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <select
            value={classId ?? ''}
            onChange={(e) => setClassId(e.target.value ? Number(e.target.value) : null)}
            className="rounded-md border border-slate-200 bg-white px-2.5 py-1.5"
          >
            <option value="">Semua Kelas</option>
            {classes.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>

          <label className="flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 py-1">
            <span className="text-slate-600">Batas Selisih Ekstrem ≥</span>
            <input
              type="number"
              value={gapThreshold}
              onChange={(e) => setGapThreshold(Math.max(10, Number(e.target.value) || 30))}
              className="w-12 rounded border border-slate-200 px-1 py-0.5 text-center"
            />
          </label>
        </div>
      </div>

      {/* Filter Pills */}
      <div className="flex flex-wrap gap-1.5">
        <button
          onClick={() => setTypeFilter(null)}
          className={`rounded-full border px-3 py-1 text-xs font-medium transition ${
            !typeFilter
              ? 'border-slate-900 bg-slate-900 text-white'
              : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
          }`}
        >
          Semua ({Object.values(countsByType).reduce((a, b) => a + b, 0)})
        </button>
        {Object.entries(ANOMALY_LABELS).map(([key, meta]) => {
          const cnt = countsByType[key] ?? 0;
          const active = typeFilter === key;
          return (
            <button
              key={key}
              onClick={() => setTypeFilter(active ? null : key)}
              className={`rounded-full border px-3 py-1 text-xs font-medium transition ${
                active
                  ? 'ring-2 ring-slate-900 ' + meta.color
                  : meta.color + ' opacity-85 hover:opacity-100'
              }`}
            >
              {meta.label} ({cnt})
            </button>
          );
        })}
      </div>

      {/* Table */}
      <div className="overflow-hidden rounded-lg border border-slate-200 bg-white">
        {loading ? (
          <div className="p-6 text-xs text-slate-500">Memeriksa anomali...</div>
        ) : items.length === 0 ? (
          <div className="p-6 text-xs text-slate-500">Tidak ada anomali untuk filter ini.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-600">
                <tr>
                  <th className="px-3 py-2 font-medium">Kelas</th>
                  <th className="px-3 py-2 font-medium">Nama Murid</th>
                  <th className="px-3 py-2 font-medium">Jenis Anomali</th>
                  <th className="px-3 py-2 font-medium text-right">NS1</th>
                  <th className="px-3 py-2 font-medium text-right">NS2</th>
                  <th className="px-3 py-2 font-medium text-right">N SAS</th>
                  <th className="px-3 py-2 font-medium text-right">Akhir</th>
                  <th className="px-3 py-2 font-medium">Keterangan</th>
                  <th className="px-3 py-2 font-medium text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {items.map((item) => {
                  const meta = ANOMALY_LABELS[item.type] ?? {
                    label: item.type,
                    color: 'bg-slate-100 text-slate-700',
                  };
                  return (
                    <tr key={item.id} className="hover:bg-slate-50">
                      <td className="px-3 py-2 font-semibold text-slate-900">{item.className}</td>
                      <td className="px-3 py-2 font-medium text-slate-800">{item.studentName}</td>
                      <td className="px-3 py-2">
                        <span
                          className={`inline-block rounded border px-2 py-0.5 text-[11px] font-medium ${meta.color}`}
                        >
                          {meta.label}
                        </span>
                      </td>
                      <td className="px-3 py-2 text-right">{item.ns1 ?? '—'}</td>
                      <td className="px-3 py-2 text-right">{item.ns2 ?? '—'}</td>
                      <td className="px-3 py-2 text-right">{item.sas ?? '—'}</td>
                      <td className="px-3 py-2 text-right font-semibold">
                        {item.finalAdj ?? item.finalRaw ?? '—'}
                      </td>
                      <td className="px-3 py-2 text-slate-600">{item.detail}</td>
                      <td className="px-3 py-2 text-right">
                        <button
                          onClick={() => onJumpToStudent(item.classId, item.studentId)}
                          className="inline-flex items-center gap-1 rounded border border-slate-200 px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100"
                        >
                          Buka & Edit
                          <ArrowRight className="h-3 w-3" />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
