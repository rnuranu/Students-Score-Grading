import * as XLSX from 'xlsx';
import type { ClassRecord, ComputedStudentRow } from '../calc.ts';
import type { NsConfigItem } from '../db.ts';

export type ExportMode = 'adjusted' | 'raw' | 'both';

export interface SheetExportInput {
  cls: ClassRecord;
  nsConfig: NsConfigItem[];
  rows: ComputedStudentRow[];
}

export interface GradeExporter {
  id: string;
  label: string;
  exportXlsx(sheets: SheetExportInput[], mode: ExportMode): Buffer;
  exportCsv(sheet: SheetExportInput, mode: ExportMode): string;
}

function buildRowsForSheet(sheet: SheetExportInput, mode: ExportMode): unknown[][] {
  const activeNs = sheet.nsConfig.filter((c) => c.active);
  const header: string[] = ['No', 'Nama Murid'];

  for (const cfg of activeNs) {
    if (mode === 'both') {
      header.push(`${cfg.label} (Asli)`, `${cfg.label} (Disesuaikan)`);
    } else {
      header.push(cfg.label);
    }
  }

  if (mode === 'both') {
    header.push('Rerata (Asli)', 'Rerata (Disesuaikan)');
    header.push('N SAS (Asli)', 'N SAS (Disesuaikan)');
    header.push('Nilai Akhir (Asli)', 'Nilai Akhir (Disesuaikan)');
  } else {
    header.push('Rerata Sumatif', 'N SAS/SAT', 'Nilai Akhir');
  }
  header.push('Catatan');

  const out: unknown[][] = [
    [`DAFTAR NILAI — ${sheet.cls.name}`],
    [`Mata Pelajaran: ${sheet.cls.subject} | Semester: ${sheet.cls.semester} | KKM: ${sheet.cls.kkm}`],
    [],
    header,
  ];

  for (const r of sheet.rows) {
    const line: unknown[] = [r.noUrut, r.name];
    for (const cfg of activeNs) {
      const cell = r.cells[cfg.key as keyof typeof r.cells];
      if (mode === 'both') {
        line.push(cell.raw ?? '', cell.adjusted ?? '');
      } else if (mode === 'raw') {
        line.push(cell.raw ?? '');
      } else {
        line.push(cell.adjusted ?? '');
      }
    }

    if (mode === 'both') {
      line.push(r.rerataRaw ?? '', r.rerataAdj ?? '');
      line.push(r.sasEffRaw ?? '', r.sasEffAdj ?? '');
      line.push(r.finalRaw ?? '', r.finalAdj ?? '');
    } else if (mode === 'raw') {
      line.push(r.rerataRaw ?? '', r.sasEffRaw ?? '', r.finalRaw ?? '');
    } else {
      line.push(r.rerataAdj ?? '', r.sasEffAdj ?? '', r.finalAdj ?? '');
    }

    line.push(r.notes || '');
    out.push(line);
  }

  return out;
}

export const standardExporter: GradeExporter = {
  id: 'standard',
  label: 'Rekap Standar (.xlsx / .csv)',

  exportXlsx(sheets: SheetExportInput[], mode: ExportMode): Buffer {
    const wb = XLSX.utils.book_new();
    for (const sheet of sheets) {
      const aoa = buildRowsForSheet(sheet, mode);
      const ws = XLSX.utils.aoa_to_sheet(aoa);
      ws['!cols'] = [{ wch: 5 }, { wch: 32 }];
      XLSX.utils.book_append_sheet(wb, ws, sheet.cls.name.slice(0, 31));
    }
    return XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }) as Buffer;
  },

  exportCsv(sheet: SheetExportInput, mode: ExportMode): string {
    const aoa = buildRowsForSheet(sheet, mode);
    const ws = XLSX.utils.aoa_to_sheet(aoa);
    return XLSX.utils.sheet_to_csv(ws);
  },
};

// Registry siap diperluas untuk format e-Rapor nanti:
// export const EXPORTERS = { standard: standardExporter, eraport: eraportExporter };
export const EXPORTERS = {
  standard: standardExporter,
};
