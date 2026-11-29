<div align="center">
  <img src="./src/app/icon.png" alt="Logo Gemini Resets" width="88" />
  <h1>Gemini Resets</h1>
  <p><strong>Riwayat pengumuman reset kuota Gemini di Antigravity, dalam satu tempat.</strong></p>
  <p>
    <a href="https://geminireset.fajrifarid.com"><strong>Buka Aplikasi Live</strong></a>
    &nbsp;·&nbsp;
    <a href="https://geminireset.fajrifarid.com/notes">Community Notes</a>
    &nbsp;·&nbsp;
    <a href="./CHANGELOG.md">Changelog</a>
    &nbsp;·&nbsp;
    <a href="https://github.com/fajri-farid/gemini-ag-reset/releases">Releases</a>
    &nbsp;·&nbsp;
    <a href="./LICENSE">Lisensi MIT</a>
  </p>
</div>

<p align="center">
  <a href="https://geminireset.fajrifarid.com">
    <img src="./docs/screenshots/home-desktop.png" alt="Beranda Gemini Resets di desktop: status reset terakhir, tiga metrik ringkas, dan heatmap harian 52 minggu" width="100%" />
  </a>
</p>

Pengumuman reset kuota Gemini mudah terlewat di linimasa X. **Gemini Resets** memantau akun [@_mohansolo](https://x.com/_mohansolo) dan merangkum setiap pengumuman reset supaya kamu bisa langsung menjawab **kapan reset terakhir diumumkan?** Semua halaman publiknya bisa langsung diakses tanpa login.

---

## Fitur Utama

- **Status reset instan & jenis reset** — Langsung lihat kapan pengumuman terakhir muncul (`< 24 jam` ditandai khusus), lengkap dengan pembeda reset reguler, **Banked Reset** (`BANKED RESET`), atau gabungan keduanya (`RESET + BANKED`), serta label target paket (*Ultra only*, *Pro & Ultra*) bila spesifik.
- **Heatmap harian & ringkasan metrik** — Heatmap 52 minggu dengan *Dynamic Start* (menandai tanggal mulai pemantauan secara jujur) dan pembeda warna untuk reguler, banked, maupun hari dengan keduanya. Dilengkapi total reset, rata-rata jeda, dan penantian terlama.
- **Arsip bukti kronologis** — Setiap catatan menyimpan teks pengumuman, jeda antarpengumuman (hari, jam, dan menit), serta tautan langsung ke unggahan asli di X.
- **Notifikasi browser** — Aktifkan **Notify me** langsung dari beranda tanpa login untuk mendapat kabar saat reset baru diumumkan (di iPhone/iPad, tambahkan dulu ke **Home Screen**).
- **Kartu berbagi (*Share Cards*)** — Buat dan unduh gambar siap unggah format **4:5 Feed** atau **9:16 Story**, atur bahasa & zona waktu, lalu bagikan langsung atau salin teks untuk WhatsApp, X, dan Threads.
- **Community Notes & Site Love** — Tinggalkan catatan di dinding komunitas dengan berbagai desain, warna, dan *mood*, atau ketuk tombol hati untuk memberi dukungan tanpa login.
- **Bilingual & zona waktu fleksibel** — Pilih bahasa **English (`EN`)** atau **Bahasa Indonesia (`ID`)**, serta tampilan waktu **`Varun time (PT)`** atau **`Local time`**.

---

## Galeri Tampilan

### Arsip Pengumuman & Kartu Berbagi

<table>
  <tr>
    <td width="50%" valign="top">
      <img src="./docs/screenshots/announcements-archive.png" alt="Arsip pengumuman reset kronologis dengan jeda waktu dan tautan ke unggahan asli di X" width="100%" />
      <p align="center"><strong>Arsip Pengumuman</strong><br /><sub>Isi unggahan asli, jeda antarpengumuman, tombol Share, dan tautan langsung ke X.</sub></p>
    </td>
    <td width="50%" valign="top">
      <img src="./docs/screenshots/share-modal.png" alt="Modal Share Card dengan pratinjau PNG, pilihan 4:5 Feed atau 9:16 Story, dan template pesan" width="100%" />
      <p align="center"><strong>Kartu Berbagi (Share Cards)</strong><br /><sub>Pratinjau PNG langsung (4:5 Feed / 9:16 Story) & template pesan WhatsApp, X, dan Threads.</sub></p>
    </td>
  </tr>
</table>

### Community Notes & Tampilan Mobile

<table>
  <tr>
    <td width="69%" valign="top">
      <img src="./docs/screenshots/community-notes.png" alt="Dinding Community Notes dengan kartu sticky note warna-warni dan filter mood" width="100%" />
      <p align="center"><strong>Community Notes</strong><br /><sub>Dinding catatan komunitas dengan filter mood, variasi desain, dan lencana <em>Loved by maker</em>.</sub></p>
    </td>
    <td width="31%" valign="top">
      <img src="./docs/screenshots/home-mobile.png" alt="Tampilan responsif Gemini Resets di layar mobile" width="100%" />
      <p align="center"><strong>Responsif di Mobile</strong><br /><sub>Tata letak ringkas dan nyaman dibaca di layar ponsel.</sub></p>
    </td>
  </tr>
</table>

<details>
  <summary><strong>Lihat juga tampilan halaman Changelog (/changelog)</strong></summary>
  <br />
  <p align="center">
    <img src="./docs/screenshots/changelog.png" alt="Halaman Changelog Gemini Resets yang menampilkan riwayat rilis tiap versi" width="92%" />
  </p>
</details>

---

## Bagaimana Riwayatnya Disusun

Pemeriksaan unggahan baru dari [@_mohansolo](https://x.com/_mohansolo) dijadwalkan berjalan otomatis setiap beberapa saat. Gemini membantu menyaring pengumuman reset (termasuk jenis reset dan target paket) dari unggahan lain.

Beranda selalu menampilkan kapan pengecekan terakhir berlangsung (*Last checked*). Saat pengecekan tertunda, riwayat yang sudah tersimpan tetap bisa dibaca dengan normal. Heatmap juga menandai tanggal mulai pemantauan sehingga hari sebelum tanggal tersebut dikenali sebagai periode sebelum pemantauan, bukan hari tanpa reset.

---

## Teknologi & Pengembangan Lokal

**Teknologi utama:** Next.js (App Router) · React · TypeScript · Tailwind CSS v4 · `lucide-react` · Firebase Cloud Firestore · Gemini API (`@google/genai`) · Web Push API · Vitest

```bash
pnpm install
cp .env.example .env.local
pnpm dev
```

Isi variabel lingkungan pada `.env.local` sesuai template di [`.env.example`](./.env.example).

```bash
pnpm typecheck      # Cek tipe TypeScript
pnpm lint           # Cek ESLint
pnpm test           # Jalankan unit test (Vitest)
pnpm security:check # Audit keamanan repo publik
```

---

## Open Source

Gemini Resets adalah proyek independen oleh [Fajri Farid](https://fajrifarid.com) dan dirilis dengan [lisensi MIT](./LICENSE). Proyek ini tidak berafiliasi dengan Google.

Catatan perubahan tiap versi tersedia di [CHANGELOG.md](./CHANGELOG.md) serta halaman [GitHub Releases](https://github.com/fajri-farid/gemini-ag-reset/releases). Jika ada pengumuman yang terlewat atau salah tercatat, silakan buka *issue* dan sertakan tautan ke unggahan aslinya.
