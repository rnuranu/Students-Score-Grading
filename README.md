# Students Score Grading

Aplikasi web lokal untuk pengolahan, tracking, deteksi anomali, dan pengkatrolan nilai siswa (Orek-Orekan Nilai Digital).

## Fitur Utama

- **Dashboard**: Ringkasan statistik nilai per kelas, distribusi nilai, siswa di bawah KKM, dan grafik interaktif.
- **Orek-Orekan Nilai**: Input nilai per komponen (`NS1`, `NS2`, `NS3`, `SAS/SAT`, dll.) dengan perhitungan rumus otomatis serta *live preview* hasil katrol.
- **Nilai Minimal & Katrol**: Pengkatrolan nilai non-destruktif dengan beberapa metode, *safety guards* (tidak menurunkan nilai, mengecualikan nilai `0`), serta *override* manual per siswa.
- **Deteksi Anomali**: Menemukan nilai kosong, nilai nol, selisih ekstrem antar komponen, dan ketidaksesuaian data.
- **Konverter Rekap Note**: Mengonversi catatan/centang menjadi skor numerik terstruktur.
- **Import / Export Excel**: Impor dan ekspor data nilai dalam format `.xlsx`.

## Tech Stack

- **Backend**: Node.js 22+ (`node:sqlite`), Express 5, TypeScript, SheetJS (`xlsx`)
- **Frontend**: React 19, Vite 6, Tailwind CSS 4, Recharts, Lucide React

## Cara Menjalankan

### Prasyarat
- Node.js 22+ (karena menggunakan modul bawaan `node:sqlite`)

### Instalasi & Jalankan
```bash
cd webapp
npm install
npm run build
npm start
```

Atau di macOS dapat langsung menjalankan:
```bash
./start-nilai.command
```

Setelah berjalan, buka browser ke `http://localhost:3001`.

## Catatan Privasi

Repository ini hanya berisi kode sumber aplikasi. Seluruh data siswa, file Excel (`*.xlsx`), folder `erapor/`, `X/`, `XI/`, serta database lokal (`webapp/data/`) dikecualikan melalui `.gitignore` agar tidak terekspos ke publik.
