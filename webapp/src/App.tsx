import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  BookCheck,
  FileSpreadsheet,
  Sliders,
  Table2,
} from 'lucide-react';
import { api } from './api';
import type { ClassRecord } from './types';
import { DashboardPage } from './pages/DashboardPage';
import { GradebookPage } from './pages/GradebookPage';
import { AnomaliesPage } from './pages/AnomaliesPage';
import { AdjustmentsPage } from './pages/AdjustmentsPage';
import { ImportExportPage } from './pages/ImportExportPage';
import { RekapNotePage } from './pages/RekapNotePage';

type TabKey =
  | 'dashboard'
  | 'gradebook'
  | 'rekap_note'
  | 'anomalies'
  | 'adjustments'
  | 'import_export';

export default function App() {
  const [tab, setTab] = useState<TabKey>('dashboard');
  const [classes, setClasses] = useState<ClassRecord[]>([]);
  const [selectedClassId, setSelectedClassId] = useState<number | null>(null);
  const [highlightStudentId, setHighlightStudentId] = useState<number | null>(null);
  const [anomalyTypeFilter, setAnomalyTypeFilter] = useState<string | null>(null);
  const [adjustmentScope, setAdjustmentScope] = useState<string>('global');
  const [refreshKey, setRefreshKey] = useState(0);

  const loadClasses = () => {
    api.getClasses().then((list) => {
      setClasses(list);
      if (!selectedClassId && list.length > 0) {
        setSelectedClassId(list[0].id);
      }
    });
  };

  useEffect(() => {
    loadClasses();
  }, [refreshKey]);

  const handleOpenClass = (classId: number) => {
    setSelectedClassId(classId);
    setHighlightStudentId(null);
    setTab('gradebook');
  };

  const handleJumpToStudent = (classId: number, studentId: number) => {
    setSelectedClassId(classId);
    setHighlightStudentId(studentId);
    setTab('gradebook');
  };

  const handleOpenAnomalies = (type?: string) => {
    setAnomalyTypeFilter(type ?? null);
    setTab('anomalies');
  };

  const handleOpenKatrolForClass = (classId: number) => {
    setAdjustmentScope(String(classId));
    setTab('adjustments');
  };

  const navItems: Array<{ key: TabKey; label: string; icon: typeof BarChart3 }> = [
    { key: 'dashboard', label: 'Dashboard', icon: BarChart3 },
    { key: 'gradebook', label: 'Orek-Orekan', icon: Table2 },
    { key: 'rekap_note', label: 'Catatan (NS2)', icon: BookCheck },
    { key: 'anomalies', label: 'Anomali', icon: AlertTriangle },
    { key: 'adjustments', label: 'Nilai Min & Katrol', icon: Sliders },
    { key: 'import_export', label: 'Import / Export', icon: FileSpreadsheet },
  ];

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <header className="sticky top-0 z-20 border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2 px-4 py-2.5">
          <div className="flex items-center gap-2">
            <div className="flex h-7 w-7 items-center justify-center rounded-md bg-slate-900 text-xs font-bold text-white">
              S5
            </div>
            <div>
              <div className="text-sm font-bold leading-tight text-slate-900">
                Orek-Orekan Nilai S1 26/27
              </div>
              <div className="text-[11px] text-slate-500">SMA Negeri 5 Semarang</div>
            </div>
          </div>

          <nav className="flex flex-wrap items-center gap-1">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = tab === item.key;
              return (
                <button
                  key={item.key}
                  onClick={() => setTab(item.key)}
                  className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition ${
                    active
                      ? 'bg-slate-900 text-white'
                      : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>
        </div>
      </header>

      <main className="mx-auto max-w-7xl p-4">
        {tab === 'dashboard' && (
          <DashboardPage
            key={refreshKey}
            onOpenClass={handleOpenClass}
            onJumpToStudent={handleJumpToStudent}
            onOpenAnomalies={handleOpenAnomalies}
          />
        )}
        {tab === 'gradebook' && (
          <GradebookPage
            classes={classes}
            selectedClassId={selectedClassId}
            highlightStudentId={highlightStudentId}
            onSelectClass={(id) => {
              setSelectedClassId(id);
              setHighlightStudentId(null);
            }}
            onOpenKatrolForClass={handleOpenKatrolForClass}
            onClassesChanged={() => setRefreshKey((k) => k + 1)}
          />
        )}
        {tab === 'rekap_note' && (
          <RekapNotePage
            classes={classes}
            onDataChanged={() => setRefreshKey((k) => k + 1)}
          />
        )}
        {tab === 'anomalies' && (
          <AnomaliesPage
            classes={classes}
            initialTypeFilter={anomalyTypeFilter}
            onJumpToStudent={handleJumpToStudent}
          />
        )}
        {tab === 'adjustments' && (
          <AdjustmentsPage
            classes={classes}
            initialScope={adjustmentScope}
            onChanged={() => setRefreshKey((k) => k + 1)}
          />
        )}
        {tab === 'import_export' && (
          <ImportExportPage
            classes={classes}
            onDataChanged={() => setRefreshKey((k) => k + 1)}
          />
        )}
      </main>
    </div>
  );
}
