import React, { useState } from 'react';
import {
  ArrowRight,
  Building2,
  CheckCircle2,
  Clock,
  KeyRound,
  Loader2,
  LogOut,
  Search,
  ShieldCheck,
  Store,
  XCircle,
} from 'lucide-react';
import { GoogleSignInButton } from './GoogleSignInButton';
import {
  lookupStoreByCode,
  normalizeStoreCode,
  submitStoreJoinRequest,
  type StoreCodeInfo,
  type StoreJoinRequest,
  type StoreWorkspace,
} from '../services/storeWorkspaceService';
import { isDarkColor } from '../services/lobbyConfigService';
import { DEFAULT_LOGIN_CONFIG, type LoginConfig } from '../services/loginConfigService';
import type { UserProfile } from '../types/multiStorage';

interface StoreLoginScreenProps {
  isSignedIn: boolean;
  signingIn: boolean;
  authError: string | null;
  userProfile: UserProfile | null;
  assignedStores: StoreWorkspace[];
  myJoinRequests: StoreJoinRequest[];
  pendingStoreCodeHint: string;
  onChangeStoreCodeHint: (code: string) => void;
  onSignIn: () => void;
  onSignOut: () => void;
  onEnterStore: (store: StoreWorkspace) => void;
  onOpenAdminHub?: () => void;
  isAdmin?: boolean;
  loginConfig?: LoginConfig;
}

export const StoreLoginScreen: React.FC<StoreLoginScreenProps> = ({
  isSignedIn,
  signingIn,
  authError,
  userProfile,
  assignedStores,
  myJoinRequests,
  pendingStoreCodeHint,
  onChangeStoreCodeHint,
  onSignIn,
  onSignOut,
  onEnterStore,
  onOpenAdminHub,
  isAdmin = false,
  loginConfig = DEFAULT_LOGIN_CONFIG,
}) => {
  const cfg = loginConfig;
  const panelIsDark = isDarkColor(cfg.panelBgColor);
  const accentIsDark = isDarkColor(cfg.accentColor);
  const [note, setNote] = useState('');
  const [checking, setChecking] = useState(false);
  const [foundStore, setFoundStore] = useState<StoreCodeInfo | null>(null);
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [submittingReq, setSubmittingReq] = useState(false);
  const [reqSuccess, setReqSuccess] = useState<string | null>(null);

  const activeAssignedStores = assignedStores.filter((s) => s.status === 'ACTIVE');
  const pendingJoinRequests = myJoinRequests.filter((r) => r.status === 'PENDING');
  const hasLockedStore = !isAdmin && activeAssignedStores.length > 0;

  // Auto-lookup the Store Code entered before Google Sign-In so staff doesn't have to retype
  React.useEffect(() => {
    if (!isSignedIn || !userProfile || hasLockedStore || pendingJoinRequests.length > 0) return;
    const cleanCode = normalizeStoreCode(pendingStoreCodeHint);
    if (cleanCode.length < 2 || foundStore?.code === cleanCode || checking) return;
    let cancelled = false;
    setChecking(true);
    setLookupError(null);
    void lookupStoreByCode(cleanCode)
      .then((info) => {
        if (cancelled) return;
        if (!info) {
          setLookupError(`Kode Toko "${cleanCode}" tidak ditemukan. Pastikan kode sudah benar.`);
          return;
        }
        if (info.status !== 'ACTIVE') {
          setLookupError(`Toko "${info.name}" (${info.code}) sedang diarsipkan dan belum aktif.`);
          return;
        }
        setFoundStore(info);
      })
      .catch(() => {
        // user can retry via Cek Kode button
      })
      .finally(() => {
        if (!cancelled) setChecking(false);
      });
    return () => {
      cancelled = true;
    };
  }, [isSignedIn, userProfile, hasLockedStore, pendingJoinRequests.length, pendingStoreCodeHint]);

  const handleCheckCodeAndEnter = async (e: React.FormEvent) => {
    e.preventDefault();
    setLookupError(null);
    setReqSuccess(null);
    setFoundStore(null);

    const cleanCode = normalizeStoreCode(pendingStoreCodeHint);
    if (cleanCode.length < 2) {
      setLookupError('Masukkan Kode Toko minimal 2 karakter (contoh: TOKO-01 atau BDG-01).');
      return;
    }
    onChangeStoreCodeHint(cleanCode);

    // If user already has access to a store with this exact code, enter directly!
    const directMatch = activeAssignedStores.find((s) => s.code === cleanCode);
    if (directMatch) {
      onEnterStore(directMatch);
      return;
    }

    if (!isSignedIn || !userProfile) {
      onSignIn();
      return;
    }

    setChecking(true);
    try {
      const info = await lookupStoreByCode(cleanCode);
      if (!info) {
        setLookupError(
          `Kode Toko "${cleanCode}" tidak ditemukan. Pastikan kode dari Admin sudah benar.`
        );
        return;
      }
      if (info.status !== 'ACTIVE') {
        setLookupError(`Toko "${info.name}" (${info.code}) sedang diarsipkan dan belum aktif.`);
        return;
      }
      setFoundStore(info);
    } catch (err) {
      setLookupError(
        err instanceof Error && !err.message.trim().startsWith('{')
          ? err.message
          : 'Gagal memeriksa Kode Toko. Coba lagi sebentar.'
      );
    } finally {
      setChecking(false);
    }
  };

  const handleSendJoinRequest = async () => {
    if (!foundStore || !userProfile) return;
    setSubmittingReq(true);
    setLookupError(null);
    try {
      await submitStoreJoinRequest(
        {
          uid: userProfile.uid,
          email: userProfile.email,
          displayName: userProfile.displayName,
        },
        foundStore,
        note
      );
      setReqSuccess(
        `Permintaan bergabung ke "${foundStore.name}" (${foundStore.code}) berhasil dikirim. Setelah Admin menyetujui, halaman ini otomatis masuk ke ruang kerja toko Anda.`
      );
      setFoundStore(null);
      setNote('');
    } catch (err) {
      setLookupError(
        err instanceof Error && !err.message.trim().startsWith('{')
          ? err.message
          : 'Gagal mengirim permintaan bergabung ke toko ini.'
      );
    } finally {
      setSubmittingReq(false);
    }
  };

  return (
    <div
      className="min-h-screen flex flex-col justify-center px-4 py-8 sm:px-6 lg:px-8 transition-colors"
      style={{ backgroundColor: cfg.pageBgColor }}
    >
      <div className="w-full max-w-4xl mx-auto grid grid-cols-1 lg:grid-cols-12 bg-white border border-slate-200 rounded-2xl shadow-sm overflow-hidden">
        {/* Left Identity Column */}
        <div
          className={`lg:col-span-5 p-6 sm:p-8 flex flex-col justify-between gap-8 transition-colors ${
            panelIsDark ? 'text-white' : 'text-slate-900'
          }`}
          style={{ backgroundColor: cfg.panelBgColor }}
        >
          <div className="space-y-5">
            <div className="inline-flex items-center gap-2.5">
              <div
                className={`w-9 h-9 rounded-xl border flex items-center justify-center ${
                  panelIsDark
                    ? 'bg-white/10 border-white/15'
                    : 'bg-slate-900/5 border-slate-900/10'
                }`}
              >
                <Store className="w-5 h-5" />
              </div>
              <span className="text-sm font-bold tracking-tight">{cfg.brandName}</span>
            </div>

            <div className="space-y-2.5">
              <h1 className="text-2xl sm:text-[26px] font-bold tracking-tight leading-snug">
                {cfg.heroTitle}
              </h1>
              <p
                className={`text-sm leading-relaxed ${
                  panelIsDark ? 'text-white/80' : 'text-slate-700'
                }`}
              >
                {cfg.heroSubtitle}
              </p>
            </div>
          </div>

          <div
            className={`space-y-3 pt-4 border-t text-xs ${
              panelIsDark ? 'border-white/10 text-white/80' : 'border-slate-900/10 text-slate-700'
            }`}
          >
            <div className="flex items-start gap-2.5">
              <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
              <div>
                <div className="font-semibold">{cfg.highlight1Title}</div>
                <div className="opacity-85 mt-0.5">{cfg.highlight1Desc}</div>
              </div>
            </div>
            <div className="flex items-start gap-2.5">
              <Building2 className="w-4 h-4 text-sky-400 shrink-0 mt-0.5" />
              <div>
                <div className="font-semibold">{cfg.highlight2Title}</div>
                <div className="opacity-85 mt-0.5">{cfg.highlight2Desc}</div>
              </div>
            </div>
          </div>
        </div>

        {/* Right Login Form Column */}
        <div className="lg:col-span-7 p-6 sm:p-8 flex flex-col justify-center space-y-6">
          {!isSignedIn ? (
            <div className="space-y-5">
              <div>
                <h2 className="text-lg font-bold text-slate-900">{cfg.formTitle}</h2>
                <p className="text-xs text-slate-500 mt-1">{cfg.formSubtitle}</p>
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-slate-700" htmlFor="login-store-code">
                  {cfg.codeLabel}
                </label>
                <div className="relative">
                  <KeyRound className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    id="login-store-code"
                    type="text"
                    maxLength={24}
                    value={pendingStoreCodeHint}
                    onChange={(e) => onChangeStoreCodeHint(e.target.value.toUpperCase())}
                    placeholder={cfg.codePlaceholder}
                    className="w-full pl-9 pr-3 py-2.5 text-sm font-medium uppercase tracking-wide bg-slate-50 border border-slate-300 rounded-xl text-slate-900 placeholder:normal-case placeholder:font-normal focus:outline-none focus:ring-2 focus:ring-slate-900/15 focus:border-slate-500"
                  />
                </div>
              </div>

              <div className="pt-1 flex justify-center">
                <GoogleSignInButton
                  onClick={onSignIn}
                  disabled={signingIn}
                  label={signingIn ? 'Menghubungkan...' : cfg.buttonLabel}
                />
              </div>

              {authError && (
                <div className="px-3.5 py-2.5 text-xs text-red-800 bg-red-50 border border-red-200 rounded-xl">
                  {authError}
                </div>
              )}

              <p className="text-[11px] text-slate-400 leading-relaxed">{cfg.footerNote}</p>
            </div>
          ) : (
            <div className="space-y-5">
              {/* Signed-in account bar */}
              <div className="flex items-center justify-between gap-3 px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl">
                <div className="min-w-0">
                  <div className="text-xs font-bold text-slate-900 truncate">
                    {userProfile?.displayName || 'Akun Google'}
                  </div>
                  <div className="text-[11px] text-slate-500 truncate">
                    {userProfile?.email || ''}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={onSignOut}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium text-slate-600 bg-white border border-slate-200 rounded-lg hover:bg-slate-100 shrink-0"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  Keluar
                </button>
              </div>

              {isAdmin && onOpenAdminHub && (
                <button
                  type="button"
                  onClick={onOpenAdminHub}
                  className={`w-full inline-flex items-center justify-center gap-2 px-4 py-3 text-sm font-semibold rounded-xl hover:opacity-95 transition-opacity ${
                    accentIsDark ? 'text-white' : 'text-slate-900'
                  }`}
                  style={{ backgroundColor: cfg.accentColor }}
                >
                  <Building2 className="w-4 h-4" />
                  Buka Panel Menu
                  <ArrowRight className="w-4 h-4" />
                </button>
              )}

              {/* Assigned stores quick picker */}
              {activeAssignedStores.length > 0 && (
                <div className="space-y-2">
                  <div className="text-xs font-bold text-slate-700">
                    Toko yang Terhubung ke Akun Anda
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {activeAssignedStores.map((st) => (
                      <button
                        key={st.id}
                        type="button"
                        onClick={() => onEnterStore(st)}
                        className="text-left p-3.5 bg-white border border-slate-200 hover:border-slate-900 rounded-xl transition-colors flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span
                              className="w-2.5 h-2.5 rounded-full shrink-0"
                              style={{ backgroundColor: st.accentColor }}
                            />
                            <span className="text-sm font-bold text-slate-900 truncate">
                              {st.name}
                            </span>
                          </div>
                          <div className="text-[11px] font-medium text-slate-500 mt-0.5">
                            Kode: {st.code}
                            {st.city ? ` · ${st.city}` : ''}
                          </div>
                        </div>
                        <ArrowRight className="w-4 h-4 text-slate-400 shrink-0" />
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Waiting Lobby Banner when staff has submitted Store Code */}
              {!hasLockedStore && pendingJoinRequests.length > 0 && (
                <div className="p-4 bg-amber-50 border border-amber-200 rounded-xl space-y-2">
                  <div className="flex items-center gap-2 text-sm font-bold text-amber-950">
                    <Clock className="w-4 h-4 text-amber-700 shrink-0" />
                    Lobby Menunggu Persetujuan
                  </div>
                  <p className="text-xs text-amber-900 leading-relaxed">
                    Permintaan Anda untuk bergabung ke{' '}
                    <strong>
                      {pendingJoinRequests[0].storeName} ({pendingJoinRequests[0].storeCode})
                    </strong>{' '}
                    sudah masuk. Tunggu <strong>Admin PIC Event</strong> atau{' '}
                    <strong>Developer</strong> membagikan role Anda di menu{' '}
                    <strong>Authorized</strong>. Halaman ini otomatis masuk ke ruang kerja begitu
                    disetujui.
                  </p>
                </div>
              )}

              {/* Locked Notice for Assigned Store Members (only Developer may switch stores) */}
              {hasLockedStore && (
                <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl text-[11px] text-slate-600 leading-relaxed">
                  Akun Anda terkunci pada toko di atas. Perpindahan antar toko hanya dapat dilakukan
                  oleh <strong>Developer</strong>.
                </div>
              )}

              {/* Enter Store Code Form (only shown when account does NOT already belong to a store, or for Developer) */}
              {(!hasLockedStore && pendingJoinRequests.length === 0) && (
              <form onSubmit={(e) => void handleCheckCodeAndEnter(e)} className="space-y-3 pt-2 border-t border-slate-200">
                <div>
                  <h3 className="text-sm font-bold text-slate-900">
                    Masukkan Kode Toko Anda
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Masukkan Kode Toko lalu ajukan akses. Setelah itu Anda akan menunggu persetujuan
                    role dari Admin PIC Event di Lobby.
                  </p>
                </div>

                <div className="flex flex-col sm:flex-row gap-2">
                  <div className="relative flex-1">
                    <KeyRound className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      maxLength={24}
                      value={pendingStoreCodeHint}
                      onChange={(e) => {
                        onChangeStoreCodeHint(e.target.value.toUpperCase());
                        setFoundStore(null);
                        setLookupError(null);
                      }}
                      placeholder="Mis. BDG-01"
                      className="w-full pl-9 pr-3 py-2.5 text-sm font-semibold uppercase tracking-wide bg-slate-50 border border-slate-300 rounded-xl text-slate-900 placeholder:normal-case placeholder:font-normal focus:outline-none focus:ring-2 focus:ring-slate-900/15"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={checking}
                    className={`inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-xs font-semibold rounded-xl hover:opacity-95 disabled:opacity-50 shrink-0 ${
                      accentIsDark ? 'text-white' : 'text-slate-900'
                    }`}
                    style={{ backgroundColor: cfg.accentColor }}
                  >
                    {checking ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Search className="w-4 h-4" />
                    )}
                    Cek Kode
                  </button>
                </div>

                {lookupError && (
                  <div className="px-3.5 py-2.5 text-xs text-red-800 bg-red-50 border border-red-200 rounded-xl">
                    {lookupError}
                  </div>
                )}

                {reqSuccess && (
                  <div className="px-3.5 py-2.5 text-xs text-emerald-900 bg-emerald-50 border border-emerald-200 rounded-xl flex items-start gap-2">
                    <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-600" />
                    <span>{reqSuccess}</span>
                  </div>
                )}

                {foundStore && (
                  <div className="p-4 bg-slate-50 border border-slate-300 rounded-xl space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="text-[11px] font-semibold text-slate-500 uppercase tracking-wide">
                          Toko Ditemukan
                        </div>
                        <div className="text-sm font-bold text-slate-900 mt-0.5">
                          {foundStore.name}
                        </div>
                        <div className="text-xs text-slate-500">Kode: {foundStore.code}</div>
                      </div>
                    </div>
                    <input
                      type="text"
                      maxLength={200}
                      value={note}
                      onChange={(e) => setNote(e.target.value)}
                      placeholder="Catatan untuk Admin (opsional, mis. PIC Gudang / Kurir)"
                      className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg"
                    />
                    <button
                      type="button"
                      disabled={submittingReq}
                      onClick={() => void handleSendJoinRequest()}
                      className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-xs font-semibold rounded-lg bg-emerald-700 text-white hover:bg-emerald-800 disabled:opacity-50"
                    >
                      {submittingReq && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                      Ajukan Akses ke {foundStore.name}
                    </button>
                  </div>
                )}
              </form>
              )}

              {/* My Join Requests live status */}
              {myJoinRequests.length > 0 && (
                <div className="space-y-2 pt-2 border-t border-slate-200">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                    Status Permintaan Akses
                  </div>
                  <div className="space-y-2">
                    {myJoinRequests.map((req) => (
                      <div
                        key={req.id}
                        className="flex items-center justify-between gap-2 px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs"
                      >
                        <div className="min-w-0">
                          <div className="font-semibold text-slate-800 truncate">
                            {req.storeName} ({req.storeCode})
                          </div>
                        </div>
                        {req.status === 'PENDING' && (
                          <span className="inline-flex items-center gap-1 text-amber-800 font-semibold shrink-0">
                            <Clock className="w-3.5 h-3.5" />
                            Menunggu Admin
                          </span>
                        )}
                        {req.status === 'APPROVED' && (
                          <span className="inline-flex items-center gap-1 text-emerald-700 font-semibold shrink-0">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            Disetujui
                          </span>
                        )}
                        {req.status === 'REJECTED' && (
                          <span className="inline-flex items-center gap-1 text-red-700 font-semibold shrink-0">
                            <XCircle className="w-3.5 h-3.5" />
                            Ditolak
                          </span>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
