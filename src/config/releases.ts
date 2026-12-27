import { siteConfig } from "@/config/site";

export const CURRENT_VERSION = "0.6.1";
export const CURRENT_TAG = `v${CURRENT_VERSION}`;

export type ReleaseChangeCategory = "added" | "improved" | "fixed";

export interface ReleaseLocalizedContent {
  title: string;
  summary: string;
  sections: Partial<Record<ReleaseChangeCategory, readonly string[]>>;
}

export interface ReleaseEntry {
  version: string;
  tag: string;
  publishedOn: string;
  isLatest?: boolean;
  content: {
    en: ReleaseLocalizedContent;
    id: ReleaseLocalizedContent;
  };
}

export function getGitHubReleasesIndexUrl(): string {
  return `${siteConfig.repositoryUrl}/releases`;
}

export function getGitHubReleaseUrl(tag: string): string {
  return `${siteConfig.repositoryUrl}/releases/tag/${encodeURIComponent(tag)}`;
}

export const RELEASES: readonly ReleaseEntry[] = [
  {
    version: "0.6.1",
    tag: "v0.6.1",
    publishedOn: "2026-12-27",
    isLatest: true,
    content: {
      en: {
        title: "Reset Checks and SocialData Usage",
        summary:
          "Monitor SocialData usage in Admin and keep reset tracking on a 20-minute schedule.",
        sections: {
          added: [
            "SocialData usage shows your account balance, estimated tweet costs, empty searches, and failed searches. It flags low balance and unusually high tweet volume.",
          ],
          improved: [
            "Scheduled reset checks run every 20 minutes. Live Sync shares the search limit with scheduled checks.",
            "Use Test cached posts in Admin to test classification without making a new SocialData search.",
            "If classification fails, the tracker can retry with the posts it already retrieved.",
          ],
        },
      },
      id: {
        title: "Pengecekan Reset dan Penggunaan SocialData",
        summary:
          "Pantau penggunaan SocialData di Admin dan ikuti pengecekan reset setiap 20 menit.",
        sections: {
          added: [
            "SocialData usage menampilkan saldo akun, perkiraan biaya tweet, pencarian tanpa hasil, dan pencarian gagal. Panel ini memberi peringatan saat saldo menipis atau jumlah tweet melonjak.",
          ],
          improved: [
            "Jadwal pengecekan reset berjalan setiap 20 menit. Live Sync berbagi batas pencarian dengan pengecekan terjadwal.",
            "Gunakan Test cached posts di Admin untuk menguji klasifikasi tanpa pencarian baru ke SocialData.",
            "Jika klasifikasi gagal, pelacak bisa mencoba lagi dengan tweet yang sudah diambil.",
          ],
        },
      },
    },
  },
  {
    version: "0.6.0",
    tag: "v0.6.0",
    publishedOn: "2026-12-11",
    content: {
      en: {
        title: "Pocket Mode for Mobile",
        summary:
          "Check the latest Gemini quota reset status on your phone in one single screen without scrolling.",
        sections: {
          added: [
            "Open Pocket Mode (/pocket) from the Pocket button in the header or directly from the Home Screen app shortcut.",
            "See the latest reset status, a Wait vs avg progress bar, and @_mohansolo's announcement preview card that adapts to your screen height.",
            "Check Resets, Avg gap, and Max wait alongside an interactive 14-day mini grid—tap any day to see its status and open the original post on X.",
            "Use the thumb-friendly bottom dock to toggle Notify me, Share, or jump back to Full view anytime.",
          ],
        },
      },
      id: {
        title: "Mode Saku (/pocket) Khusus HP",
        summary:
          "Cek status reset kuota Gemini terbaru di HP dalam satu layar penuh tanpa perlu scroll.",
        sections: {
          added: [
            "Buka Mode Saku (/pocket) lewat tombol Saku di header beranda atau langsung dari pintasan aplikasi di Layar Utama.",
            "Lihat status reset terbaru, bar perbandingan jeda terhadap rata-rata, serta kartu pratinjau pengumuman @_mohansolo yang otomatis menyesuaikan tinggi layar.",
            "Pantau Total reset, Rata-rata, dan Terlama bersama grid mini 14 hari—ketuk tanggal mana saja untuk melihat statusnya dan membuka tweet asli di X.",
            "Gunakan dock bawah yang nyaman dijangkau jempol untuk mengatur Ingatkan saya, Bagikan, atau kembali ke tampilan Penuh kapan saja.",
          ],
        },
      },
    },
  },
  {
    version: "0.5.2",
    tag: "v0.5.2",
    publishedOn: "2026-12-11",
    content: {
      en: {
        title: "More Reliable Reset Notifications",
        summary:
          "Make reset notifications arrive more reliably on iPhone Home Screen apps, Android, and desktop browsers.",
        sections: {
          fixed: [
            "Reset alerts are now sent with high delivery priority so notifications can still wake and reach locked screens or devices in battery-saving mode.",
            "If your device temporarily loses signal or stays offline during a reset, the notification waits up to 12 hours so you can receive it once reconnected.",
            "If your browser or iPhone refreshes its notification token in the background, your alert subscription and language preference stay active without turning Notify me back on.",
          ],
        },
      },
      id: {
        title: "Notifikasi Reset Lebih Andal di iPhone & Perangkat Lain",
        summary:
          "Notifikasi reset kini masuk lebih konsisten di aplikasi Layar Utama iPhone, Android, dan browser desktop.",
        sections: {
          fixed: [
            "Peringatan reset kini dikirim dengan prioritas tinggi agar notifikasi tetap bisa masuk saat layar terkunci atau perangkat dalam mode hemat daya.",
            "Jika perangkat sempat hilang sinyal atau offline saat reset terjadi, notifikasi tetap disimpan hingga 12 jam agar langsung masuk begitu online kembali.",
            "Jika browser atau iPhone memperbarui token notifikasi di latar belakang, langganan dan pilihan bahasa kamu tetap aktif tanpa perlu menyalakan ulang tombol Beri tahu saya.",
          ],
        },
      },
    },
  },
  {
    version: "0.5.1",
    tag: "v0.5.1",
    publishedOn: "2026-11-29",
    content: {
      en: {
        title: "Automatic Tab Refresh on Reset Alerts",
        summary:
          "Keep open Gemini Resets tabs up to date automatically when a reset notification arrives or is opened.",
        sections: {
          fixed: [
            "If you already have Gemini Resets open when a reset alert arrives or when you open the notification, the status card, metrics, heatmap, and announcements list update quietly without a manual page reload.",
            "If you have Write a note or the Share modal open when an alert arrives, the update waits until you close it.",
            "Newly announced resets appear at the top of the announcements list without clearing older items you already loaded.",
          ],
        },
      },
      id: {
        title: "Pembaruan Tab Otomatis Saat Notifikasi Reset",
        summary:
          "Tab Gemini Resets yang sudah terbuka kini ikut diperbarui secara otomatis saat notifikasi reset masuk atau dibuka.",
        sections: {
          fixed: [
            "Jika tab Gemini Resets sudah terbuka saat notifikasi reset masuk atau saat kamu membuka notifikasinya, kartu status, metrik, heatmap, dan daftar pengumuman langsung diperbarui secara halus tanpa perlu muat ulang manual.",
            "Jika kamu sedang membuka modal Tulis catatan atau Bagikan saat notifikasi masuk, pembaruan akan menunggu hingga modal ditutup.",
            "Pengumuman reset terbaru langsung muncul di urutan paling atas tanpa menghapus riwayat lama yang sudah kamu muat.",
          ],
        },
      },
    },
  },
  {
    version: "0.5.0",
    tag: "v0.5.0",
    publishedOn: "2026-11-29",
    content: {
      en: {
        title: "Banked Resets & Plan Labels",
        summary:
          "Tell at a glance whether a Gemini quota announcement is a regular reset, a banked reset, or both, and which plans are included.",
        sections: {
          added: [
            "Banked and hybrid reset badges on the home page status card, daily heatmap, and announcements archive (BANKED RESET and RESET + BANKED), while keeping the view clean until a banked reset is recorded.",
            "Plan labels (such as Ultra only or Pro & Ultra) whenever an announcement applies only to specific paid plans, without adding extra labels for resets that apply to everyone.",
            "Color-coded heatmap cells distinguishing Regular, Banked, and days with Both using a diagonal split, with each legend item appearing only when that type exists in the history.",
            "Reset type breakdown under Resets once banked or hybrid resets are recorded.",
          ],
          improved: [
            "Share cards, link previews, suggested messages, and browser notifications now include the reset type and affected plan when specific, and keep banked reset announcement cards fresh for 24 hours.",
          ],
        },
      },
      id: {
        title: "Banked Reset & Label Paket",
        summary:
          "Lihat sekilas apakah pengumuman kuota Gemini berupa reset reguler, banked reset, atau keduanya, beserta paket yang mendapatkannya.",
        sections: {
          added: [
            "Badge BANKED RESET dan RESET + BANKED di kartu status beranda, heatmap harian, dan arsip pengumuman, sambil menjaga tampilan tetap bersih sebelum ada banked reset yang tercatat.",
            "Label paket (seperti Khusus Ultra atau Pro & Ultra) saat pengumuman hanya berlaku untuk paket berbayar tertentu, tanpa menambah label ekstra untuk reset yang berlaku bagi semua pengguna.",
            "Warna kotak heatmap untuk membedakan Reguler, Banked, dan hari dengan Keduanya (belahan diagonal), dengan legenda yang hanya tampil saat jenis tersebut sudah ada di riwayat.",
            "Rincian jenis reset di bawah Total reset begitu ada banked reset atau pengumuman gabungan yang tercatat.",
          ],
          improved: [
            "Kartu bagikan, pratinjau tautan, pesan siap salin, dan notifikasi browser kini menyertakan jenis reset serta paket terkait bila spesifik, dan kartu pengumuman banked reset tetap aktif selama 24 jam.",
          ],
        },
      },
    },
  },
  {
    version: "0.4.0",
    tag: "v0.4.0",
    publishedOn: "2026-11-28",
    content: {
      en: {
        title: "Reset Alerts",
        summary:
          "Get a browser notification when a Gemini quota reset is announced in Antigravity.",
        sections: {
          added: [
            "Select Notify me on the home page and allow notifications. You can turn on alerts without signing in.",
            "Select Turn off alerts on the home page whenever you want to stop receiving them.",
            "On iPhone or iPad, add Gemini Resets to your Home Screen before turning on alerts.",
          ],
        },
      },
      id: {
        title: "Notifikasi Reset",
        summary:
          "Dapatkan notifikasi di browser saat ada pengumuman reset kuota Gemini di Antigravity.",
        sections: {
          added: [
            "Pilih Ingatkan saya di beranda, lalu izinkan notifikasi. Kamu bisa mengaktifkannya tanpa login.",
            "Pilih Matikan notifikasi di beranda kapan saja untuk berhenti menerima notifikasi.",
            "Di iPhone atau iPad, tambahkan Gemini Resets ke Layar Utama sebelum mengaktifkan notifikasi.",
          ],
        },
      },
    },
  },
  {
    version: "0.3.0",
    tag: "v0.3.0",
    publishedOn: "2026-11-27",
    content: {
      en: {
        title: "Share Reset Updates",
        summary:
          "Let friends know when Gemini quota resets in Antigravity.",
        sections: {
          added: [
            "Share from the reset status on the home page or from any announcement in the archive.",
            "Preview and download an image for a post or story. Choose the language and time zone before you share.",
            "Share an individual announcement or a summary of the reset history. You can share the image directly from supported browsers.",
            "Copy the suggested message, open it in WhatsApp, or start a draft on X or Threads.",
            "The Gemini Resets link can show the latest reset status in apps that support link previews.",
          ],
        },
      },
      id: {
        title: "Bagikan Kabar Reset",
        summary:
          "Kabari teman saat kuota Gemini di Antigravity direset.",
        sections: {
          added: [
            "Bagikan dari status reset di beranda atau dari pengumuman mana pun di arsip.",
            "Lihat pratinjau dan unduh gambar untuk unggahan atau story. Pilih bahasa dan zona waktu sebelum membagikannya.",
            "Bagikan satu pengumuman atau ringkasan riwayat reset. Di browser yang mendukung, gambar bisa langsung dibagikan.",
            "Salin pesan yang sudah disiapkan, buka di WhatsApp, atau buat draf di X maupun Threads.",
            "Tautan Gemini Resets bisa menampilkan status reset terbaru di aplikasi yang mendukung pratinjau tautan.",
          ],
        },
      },
    },
  },
  {
    version: "0.2.0",
    tag: "v0.2.0",
    publishedOn: "2026-11-27",
    content: {
      en: {
        title: "Community Notes & Site Love",
        summary:
          "Share a note with the Gemini Resets community or tap the heart to show your support.",
        sections: {
          added: [
            "Community Notes on the home page, with a shortcut to the wall on desktop and mobile.",
            "Write a note with a live preview, five designs, five colors or a random color, and an optional mood.",
            "Browse the full notes archive and filter by mood or Loved by maker.",
            "Tap the Site Love heart to show your support without signing in.",
          ],
        },
      },
      id: {
        title: "Catatan Komunitas & Tombol Love",
        summary:
          "Tulis catatan untuk komunitas Gemini Resets atau ketuk tombol hati untuk memberi dukungan.",
        sections: {
          added: [
            "Catatan Komunitas di beranda, dengan pintasan ke dinding catatan di desktop dan ponsel.",
            "Tulis catatan dengan pratinjau langsung, lima desain, lima warna atau pilihan acak, dan suasana hati opsional.",
            "Jelajahi arsip catatan dan saring berdasarkan suasana hati atau Disukai pembuat.",
            "Ketuk tombol Love untuk memberi dukungan tanpa login.",
          ],
        },
      },
    },
  },
  {
    version: "0.1.0",
    tag: "v0.1.0",
    publishedOn: "2026-11-27",
    content: {
      en: {
        title: "Initial Public Release",
        summary:
          "First public release of Gemini Resets for tracking @_mohansolo Gemini quota reset announcements in Antigravity.",
        sections: {
          added: [
            "Instant status card on the home page showing whether a reset was announced within the last 24 hours (RESET RECENTLY vs WAITING), with a direct link to @_mohansolo's original post on X.",
            "Three summary metrics: total resets recorded, average interval between resets, and longest wait.",
            "52-week daily reset history heatmap starting from the active tracking date, with interactive per-day details.",
            "Chronological reset announcements archive with original post excerpts, time gaps between announcements, and pagination.",
            "Time zone toggle (Varun time (PT) vs Local time) and bilingual EN / ID interface with saved preferences.",
            "Automated hourly checks for new reset announcements with a live \"Last checked\" status indicator.",
            "Version badge and dedicated /changelog page to follow future product updates.",
          ],
        },
      },
      id: {
        title: "Rilis Publik Perdana",
        summary:
          "Rilis publik pertama Gemini Resets untuk memantau pengumuman reset kuota Gemini di Antigravity dari @_mohansolo.",
        sections: {
          added: [
            "Kartu status instan di beranda yang menampilkan apakah reset baru diumumkan dalam 24 jam terakhir (BARU DI-RESET vs MENUNGGU), lengkap dengan tautan langsung ke unggahan asli @_mohansolo di X.",
            "Tiga ringkasan metrik: total reset tercatat, rata-rata jeda antar reset, dan penantian terlama.",
            "Heatmap riwayat reset harian 52 minggu yang dimulai sejak tanggal pemantauan aktif, dengan detail interaktif per tanggal.",
            "Arsip kronologis pengumuman reset beserta cuplikan unggahan asli, jeda waktu antarpengumuman, dan pagination.",
            "Toggle zona waktu (Waktu Varun (PT) vs Waktu lokal) serta antarmuka dwibahasa EN / ID dengan preferensi tersimpan.",
            "Pemeriksaan pengumuman reset otomatis setiap jam dengan indikator status \"Terakhir dicek\" secara langsung.",
            "Penanda versi dan halaman khusus /changelog untuk mengikuti pembaruan produk berikutnya.",
          ],
        },
      },
    },
  },
];
