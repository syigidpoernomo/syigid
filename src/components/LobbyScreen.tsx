import React from 'react';
import {
  ArrowRight,
  Clock,
  Layers,
  LogOut,
  ScanBarcode,
  ShieldCheck,
  Store,
  Truck,
  Users,
  Warehouse,
} from 'lucide-react';
import lobbyHeroImg from '../assets/images/lobby_inventory_hero_1797872622715.jpg';
import type { UserProfile } from '../types/multiStorage';
import { GoogleSignInButton } from './GoogleSignInButton';

interface LobbyScreenProps {
  isSignedIn: boolean;
  signingIn: boolean;
  isPendingRole: boolean;
  userProfile: UserProfile | null;
  authError: string | null;
  eventName?: string;
  onSignIn: () => void;
  onSignOut: () => void;
  onContinueLocal?: () => void;
}

const WORKFLOW_STEPS = [
  {
    index: '01',
    title: 'Storage Toko',
    desc: 'Pusat pencatatan stok awal, barang masuk, penjualan, dan pengeluaran gudang utama.',
    icon: Warehouse,
  },
  {
    index: '02',
    title: 'Storage Event',
    desc: 'Menampilkan khusus barang yang benar-benar dikirim dan diterima dari Storage Toko.',
    icon: Layers,
  },
  {
    index: '03',
    title: 'Storage Booth',
    desc: 'Penerimaan, cek fisik, dan isolasi stok per booth atau brand tanpa tercampur.',
    icon: Store,
  },
  {
    index: '04',
    title: 'Pengiriman',
    desc: 'Serah terima kurir dan surat jalan dengan pelacakan status terima lintas perangkat.',
    icon: Truck,
  },
];

const KEY_CAPABILITIES = [
  {
    title: 'Sinkron Aman Banyak Perangkat',
    desc: 'Staf gudang, admin, dan tim lapangan dapat menginput bersamaan dengan pembaruan per barang agar angka tidak saling menimpa.',
    icon: Users,
  },
  {
    title: 'Pencarian Barcode & PLU',
    desc: 'Setiap transaksi barang keluar, penerimaan, dan opname menampilkan Barcode serta PLU agar verifikasi fisik lebih cepat.',
    icon: ScanBarcode,
  },
  {
    title: 'Akses Berdasarkan Peran',
    desc: 'Menu otomatis menyesuaikan role tiap akun—mulai dari Admin Utama, Supervisor Event, PIC Gudang, PIC Booth, hingga Transporter.',
    icon: ShieldCheck,
  },
];

export const LobbyScreen: React.FC<LobbyScreenProps> = ({
  isSignedIn,
  signingIn,
  isPendingRole,
  userProfile,
  authError,
  eventName,
  onSignIn,
  onSignOut,
  onContinueLocal,
}) => {
  const scrollTo = (id: string) => {
    const el = document.getElementById(id);
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col">
      {/* Top Bar Contract: 3 zones */}
      <header className="sticky top-0 z-20 bg-white/95 backdrop-blur border-b border-slate-200">
        <div className="max-w-6xl mx-auto h-16 px-4 sm:px-6 flex items-center justify-between gap-8">
          <a
            href="#top"
            onClick={(e) => {
              e.preventDefault();
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            className="text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0"
            style={{ fontFamily: "'Plus Jakarta Sans', sans-serif" }}
          >
            EventApp
          </a>

          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600">
            <button
              type="button"
              onClick={() => scrollTo('alur-kerja')}
              className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
            >
              Alur Kerja
            </button>
            <button
              type="button"
              onClick={() => scrollTo('keunggulan')}
              className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
            >
              Fitur Utama
            </button>
            <button
              type="button"
              onClick={() => scrollTo('akses-tim')}
              className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
            >
              Akses Tim
            </button>
          </nav>

          <div className="flex items-center shrink-0">
            {isSignedIn ? (
              <button
                type="button"
                onClick={onSignOut}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-100 transition-colors whitespace-nowrap shrink-0"
              >
                <LogOut className="w-3.5 h-3.5" />
                Keluar
              </button>
            ) : (
              <button
                type="button"
                onClick={onSignIn}
                disabled={signingIn}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
              >
                {signingIn ? 'Memuat...' : 'Masuk Google'}
              </button>
            )}
          </div>
        </div>
      </header>

      <main id="top" className="flex-1">
        {/* Hero Split */}
        <section className="max-w-6xl mx-auto px-4 sm:px-6 pt-10 pb-12 sm:pt-14 sm:pb-16">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-stretch">
            {/* Left Content */}
            <div className="lg:col-span-6 flex flex-col justify-center space-y-6">
              <div className="space-y-4">
                <div className="flex items-center gap-2 text-xs font-medium text-slate-500">
                  <span>Ruang Kerja Operasional</span>
                  {eventName && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="truncate max-w-[240px]">{eventName}</span>
                    </>
                  )}
                </div>

                <h1
                  className="text-3xl sm:text-4xl lg:text-[2.65rem] font-bold tracking-tight text-slate-900 leading-[1.15] text-balance"
                  style={{ fontFamily: "'Plus Jakarta Sans', sans-serif" }}
                >
                  Kelola stok toko, event, dan booth dalam satu ruang kerja.
                </h1>

                <p className="text-sm sm:text-base text-slate-600 leading-relaxed max-w-xl">
                  Pantau pengiriman barang antar gudang, cetak surat jalan, dan lakukan opname
                  barcode langsung dari ponsel maupun laptop dengan sinkronisasi real-time.
                </p>
              </div>

              {/* Action / Pending State Area */}
              {isPendingRole && userProfile ? (
                <div className="bg-white border border-amber-200 rounded-xl p-5 space-y-3 max-w-lg">
                  <div className="flex items-start gap-3">
                    <div className="w-9 h-9 rounded-lg bg-amber-50 text-amber-700 flex items-center justify-center shrink-0">
                      <Clock className="w-4.5 h-4.5" />
                    </div>
                    <div className="space-y-1 min-w-0">
                      <h2 className="text-sm font-semibold text-slate-900">
                        Akun Menunggu Penetapan Role
                      </h2>
                      <p className="text-xs text-slate-600 leading-relaxed">
                        Anda masuk sebagai <strong>{userProfile.displayName}</strong> (
                        <span className="break-all">{userProfile.email}</span>). Hubungi Admin
                        Utama untuk mengaktifkan akses Anda melalui menu Role Mode. Halaman akan
                        terbuka otomatis begitu disetujui.
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2.5 pt-1">
                    <button
                      type="button"
                      onClick={onSignOut}
                      className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold text-slate-800 bg-slate-100 rounded-lg hover:bg-slate-200 transition-colors whitespace-nowrap"
                    >
                      <LogOut className="w-3.5 h-3.5" />
                      Ganti Akun Google
                    </button>
                  </div>
                </div>
              ) : (
                <div className="space-y-3 max-w-md">
                  <GoogleSignInButton onClick={onSignIn} disabled={signingIn} />

                  {authError && (
                    <div
                      role="alert"
                      className="text-xs text-red-800 bg-red-50 border border-red-200 rounded-lg px-3.5 py-2.5 leading-relaxed"
                    >
                      {authError}
                    </div>
                  )}

                  {onContinueLocal && (
                    <div className="pt-1">
                      <button
                        type="button"
                        onClick={onContinueLocal}
                        className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 transition-colors"
                      >
                        <span>Lihat tampilan lokal sementara tanpa login</span>
                        <ArrowRight className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Right Visual */}
            <div className="lg:col-span-6">
              <div className="relative h-full min-h-[260px] sm:min-h-[340px] lg:min-h-[410px] rounded-xl overflow-hidden border border-slate-200 bg-gradient-to-br from-slate-200 via-slate-100 to-blue-50">
                <img
                  src={lobbyHeroImg}
                  alt="Area persiapan stok barang dan pemindai barcode untuk operasional event"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              </div>
            </div>
          </div>
        </section>

        {/* Workflow Section */}
        <section id="alur-kerja" className="border-t border-slate-200 bg-white">
          <div className="max-w-6xl mx-auto px-4 sm:px-6 py-12 sm:py-16 space-y-8">
            <div className="max-w-xl space-y-1.5">
              <h2
                className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900"
                style={{ fontFamily: "'Plus Jakarta Sans', sans-serif" }}
              >
                Alur Distribusi Barang
              </h2>
              <p className="text-sm text-slate-600">
                Setiap lokasi memiliki catatan sendiri dan hanya menerima data dari proses
                pengiriman resmi.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6 lg:gap-8">
              {WORKFLOW_STEPS.map((step) => {
                const Icon = step.icon;
                return (
                  <div
                    key={step.index}
                    className="space-y-3 pt-4 border-t border-slate-200"
                  >
                    <div className="flex items-center justify-between text-slate-500">
                      <span className="text-xs font-mono font-semibold tabular-nums text-blue-700">
                        {step.index}
                      </span>
                      <Icon className="w-4 h-4 text-slate-400" />
                    </div>
                    <h3 className="text-sm font-semibold text-slate-900">{step.title}</h3>
                    <p className="text-xs text-slate-600 leading-relaxed">{step.desc}</p>
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* Key Capabilities */}
        <section id="keunggulan" className="border-t border-slate-200 bg-slate-50">
          <div className="max-w-6xl mx-auto px-4 sm:px-6 py-12 sm:py-16 space-y-8">
            <div className="max-w-xl space-y-1.5">
              <h2
                className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900"
                style={{ fontFamily: "'Plus Jakarta Sans', sans-serif" }}
              >
                Dirancang untuk Tim Lapangan
              </h2>
              <p className="text-sm text-slate-600">
                Ringkas saat dibuka di ponsel, tetap rapi untuk rekap stok di laptop.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              {KEY_CAPABILITIES.map((cap) => {
                const Icon = cap.icon;
                return (
                  <div
                    key={cap.title}
                    className="bg-white border border-slate-200 rounded-xl p-6 space-y-3"
                  >
                    <div className="w-9 h-9 rounded-lg bg-slate-100 text-slate-800 flex items-center justify-center">
                      <Icon className="w-4.5 h-4.5" />
                    </div>
                    <h3 className="text-sm font-semibold text-slate-900">{cap.title}</h3>
                    <p className="text-xs text-slate-600 leading-relaxed">{cap.desc}</p>
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* Team Access Note */}
        <section id="akses-tim" className="border-t border-slate-200 bg-white">
          <div className="max-w-6xl mx-auto px-4 sm:px-6 py-10 sm:py-12 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1 max-w-xl">
              <h2 className="text-base font-semibold text-slate-900">
                Siap memulai operasional event?
              </h2>
              <p className="text-xs sm:text-sm text-slate-600">
                Masuk menggunakan akun Google Anda. Staf baru akan diarahkan menunggu persetujuan
                Admin Utama sebelum akses menu dibuka.
              </p>
            </div>
            {!isSignedIn && (
              <button
                type="button"
                onClick={onSignIn}
                disabled={signingIn}
                className="inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
              >
                {signingIn ? 'Memuat...' : 'Masuk Sekarang'}
                <ArrowRight className="w-4 h-4" />
              </button>
            )}
          </div>
        </section>
      </main>

      <footer className="border-t border-slate-200 bg-slate-50">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-5 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
          <span>EventApp</span>
          <span>&copy; {new Date().getFullYear()} Manajemen Stok &amp; Distribusi Event</span>
        </div>
      </footer>
    </div>
  );
};
