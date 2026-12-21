import React, { useEffect, useRef, useState } from 'react';
import {
  ShieldCheck,
  Lock,
  Unlock,
  KeyRound,
  X,
  AlertTriangle,
  CheckCircle2,
  Eye,
  EyeOff,
} from 'lucide-react';

export const PIN_STORAGE_KEY = 'kartustok_pin_authority_v1';
export const DEFAULT_AUTHORITY_PIN = '1234';

export interface PinAuthorityConfig {
  enabled: boolean;
  pinHash: string;
  isDefaultPin: boolean;
  updatedAt: string;
  updatedByName?: string;
}

/**
 * Deterministic PIN hash (synchronous FNV-1a double-pass with salt) so config
 * verification works reliably in any browser context including iframes.
 */
export function hashAuthorityPin(pin: string): string {
  const input = `kartustok-pin-v1::${pin.trim()}`;
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < input.length; i++) {
    const c = input.charCodeAt(i);
    h1 ^= c;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= c + i;
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  return `${(h1 >>> 0).toString(16).padStart(8, '0')}${(h2 >>> 0).toString(16).padStart(8, '0')}`;
}

export function loadPinConfig(): PinAuthorityConfig {
  try {
    const raw = localStorage.getItem(PIN_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<PinAuthorityConfig>;
      if (typeof parsed.enabled === 'boolean' && typeof parsed.pinHash === 'string' && parsed.pinHash) {
        return {
          enabled: parsed.enabled,
          pinHash: parsed.pinHash,
          isDefaultPin: Boolean(parsed.isDefaultPin),
          updatedAt: parsed.updatedAt || new Date().toISOString(),
          updatedByName:
            typeof parsed.updatedByName === 'string' && parsed.updatedByName.trim()
              ? parsed.updatedByName.trim()
              : undefined,
        };
      }
    }
  } catch {
    // ignore storage errors
  }
  return {
    enabled: true,
    pinHash: hashAuthorityPin(DEFAULT_AUTHORITY_PIN),
    isDefaultPin: true,
    updatedAt: new Date().toISOString(),
  };
}

export function savePinConfig(config: PinAuthorityConfig): void {
  try {
    localStorage.setItem(PIN_STORAGE_KEY, JSON.stringify(config));
  } catch {
    // ignore quota errors
  }
}

interface PinAuthorityModalProps {
  isOpen: boolean;
  mode: 'verify' | 'settings';
  config: PinAuthorityConfig;
  isUnlocked: boolean;
  canManagePin?: boolean;
  isSavingConfig?: boolean;
  configError?: string | null;
  singleActionOnly?: boolean;
  actionDescription?: string;
  onClose: () => void;
  onVerified: (keepUnlockedForSession: boolean) => void;
  onUpdateConfig: (next: PinAuthorityConfig) => void | Promise<void>;
  onLockSession: () => void;
}

export const PinAuthorityModal: React.FC<PinAuthorityModalProps> = ({
  isOpen,
  mode,
  config,
  isUnlocked,
  canManagePin = true,
  isSavingConfig = false,
  configError = null,
  singleActionOnly = false,
  actionDescription,
  onClose,
  onVerified,
  onUpdateConfig,
  onLockSession,
}) => {
  // Verify mode state
  const [pinInput, setPinInput] = useState('');
  const [keepUnlocked, setKeepUnlocked] = useState(true);
  const [showPin, setShowPin] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // Settings mode state
  const [currentPin, setCurrentPin] = useState('');
  const [newPin, setNewPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [togglePin, setTogglePin] = useState('');
  const [adminDirectReset, setAdminDirectReset] = useState(false);

  const verifyInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setPinInput('');
    setCurrentPin('');
    setNewPin('');
    setConfirmPin('');
    setTogglePin('');
    setAdminDirectReset(false);
    setErrorMsg(null);
    setSuccessMsg(null);
    setShowPin(false);
    setKeepUnlocked(!singleActionOnly);
    const timer = setTimeout(() => {
      verifyInputRef.current?.focus();
    }, 50);
    return () => clearTimeout(timer);
  }, [isOpen, mode, singleActionOnly]);

  if (!isOpen) return null;

  const sanitizePin = (raw: string) => raw.replace(/\D/g, '').slice(0, 6);

  const handleVerifySubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    const cleaned = pinInput.trim();
    if (cleaned.length < 4) {
      setErrorMsg('Masukkan PIN 4–6 digit.');
      return;
    }
    if (hashAuthorityPin(cleaned) !== config.pinHash) {
      setErrorMsg('PIN otorisasi salah. Silakan coba lagi.');
      setPinInput('');
      verifyInputRef.current?.focus();
      return;
    }
    onVerified(singleActionOnly ? false : keepUnlocked);
  };

  const handleChangePinSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);

    if (!canManagePin) {
      setErrorMsg('Hanya Admin Utama yang dapat mengubah PIN global.');
      return;
    }
    if (!adminDirectReset && hashAuthorityPin(currentPin) !== config.pinHash) {
      setErrorMsg('PIN saat ini tidak sesuai. Jika lupa, centang opsi reset langsung khusus Admin.');
      return;
    }
    if (newPin.length < 4 || newPin.length > 6) {
      setErrorMsg('PIN baru harus terdiri dari 4 hingga 6 angka.');
      return;
    }
    if (newPin !== confirmPin) {
      setErrorMsg('Konfirmasi PIN baru tidak cocok.');
      return;
    }

    const updated: PinAuthorityConfig = {
      ...config,
      enabled: true,
      pinHash: hashAuthorityPin(newPin),
      isDefaultPin: false,
      updatedAt: new Date().toISOString(),
    };
    try {
      await onUpdateConfig(updated);
      setCurrentPin('');
      setNewPin('');
      setConfirmPin('');
      setAdminDirectReset(false);
      setSuccessMsg('PIN global berhasil diperbarui dan disinkronkan ke semua akun & perangkat.');
    } catch (err) {
      setErrorMsg(
        err instanceof Error && err.message
          ? err.message
          : 'Gagal menyimpan PIN global ke cloud. Silakan coba lagi.'
      );
    }
  };

  const handleToggleEnabled = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);

    if (!canManagePin) {
      setErrorMsg('Hanya Admin Utama yang dapat mengaktifkan atau menonaktifkan PIN global.');
      return;
    }

    if (config.enabled) {
      if (!adminDirectReset && hashAuthorityPin(togglePin) !== config.pinHash) {
        setErrorMsg('Masukkan PIN saat ini untuk menonaktifkan proteksi PIN global.');
        return;
      }
      try {
        await onUpdateConfig({
          ...config,
          enabled: false,
          updatedAt: new Date().toISOString(),
        });
        setTogglePin('');
        setSuccessMsg('Proteksi PIN global dinonaktifkan untuk semua akun & perangkat.');
      } catch (err) {
        setErrorMsg(
          err instanceof Error && err.message
            ? err.message
            : 'Gagal memperbarui status proteksi PIN di cloud.'
        );
      }
    } else {
      try {
        await onUpdateConfig({
          ...config,
          enabled: true,
          updatedAt: new Date().toISOString(),
        });
        onLockSession();
        setSuccessMsg('Proteksi PIN global diaktifkan kembali untuk semua akun & perangkat.');
      } catch (err) {
        setErrorMsg(
          err instanceof Error && err.message
            ? err.message
            : 'Gagal mengaktifkan proteksi PIN di cloud.'
        );
      }
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50"
      role="dialog"
      aria-modal="true"
      aria-labelledby="pin-authority-modal-title"
    >
      <div className="w-full max-w-md bg-white border border-slate-200 rounded-xl overflow-hidden shadow-xl">
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-slate-900 text-white flex items-center justify-center shrink-0">
              {mode === 'verify' ? (
                <Lock className="w-4 h-4" />
              ) : (
                <ShieldCheck className="w-4 h-4" />
              )}
            </div>
            <div className="min-w-0">
              <h2
                id="pin-authority-modal-title"
                className="text-sm font-semibold text-slate-900 truncate"
              >
                {mode === 'verify' ? 'Otorisasi PIN Diperlukan' : 'Pengaturan Otoritas PIN'}
              </h2>
              <p className="text-xs text-slate-500 truncate">
                {mode === 'verify'
                  ? 'Verifikasi PIN untuk mengubah atau menghapus data'
                  : 'Lindungi aksi ubah dan hapus data yang sudah ada'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-800 rounded-lg transition-colors"
            aria-label="Tutup modal PIN"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 space-y-4">
          {(errorMsg || configError) && (
            <div className="bg-red-50 border border-red-200 rounded-lg px-3.5 py-2.5 text-xs text-red-800 flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-red-600 shrink-0" />
              <span>{errorMsg || configError}</span>
            </div>
          )}

          {successMsg && (
            <div className="bg-emerald-50 border border-emerald-200 rounded-lg px-3.5 py-2.5 text-xs text-emerald-800 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>{successMsg}</span>
            </div>
          )}

          {mode === 'verify' ? (
            <form onSubmit={handleVerifySubmit} className="space-y-4">
              {actionDescription && (
                <div className="bg-slate-50 border border-slate-200 rounded-lg px-3.5 py-2.5 text-xs text-slate-700">
                  <div className="text-[11px] font-medium text-slate-500">Tindakan diminta</div>
                  <div className="font-medium text-slate-900 mt-0.5">{actionDescription}</div>
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Masukkan PIN Otorisasi (4–6 angka)
                </label>
                <div className="relative">
                  <input
                    ref={verifyInputRef}
                    type={showPin ? 'text' : 'password'}
                    inputMode="numeric"
                    pattern="[0-9]*"
                    autoComplete="one-time-code"
                    value={pinInput}
                    onChange={(e) => {
                      setPinInput(sanitizePin(e.target.value));
                      setErrorMsg(null);
                    }}
                    placeholder="••••"
                    className="w-full px-3.5 py-2.5 pr-10 text-base font-mono tabular-nums tracking-[0.3em] bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-700"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPin((v) => !v)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700"
                    aria-label={showPin ? 'Sembunyikan PIN' : 'Tampilkan PIN'}
                  >
                    {showPin ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
                {config.isDefaultPin ? (
                  <p className="text-[11px] text-slate-500 mt-1.5">
                    PIN bawaan awal: <span className="font-mono font-semibold text-slate-800">{DEFAULT_AUTHORITY_PIN}</span> (1 PIN global berlaku untuk semua akun &amp; perangkat).
                  </p>
                ) : (
                  <p className="text-[11px] text-slate-500 mt-1.5">
                    Gunakan 1 PIN bersama yang ditetapkan oleh Admin{config.updatedByName ? ` (${config.updatedByName})` : ''}.
                  </p>
                )}
              </div>

              {!singleActionOnly && (
                <label className="flex items-start gap-2.5 text-xs text-slate-700 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={keepUnlocked}
                    onChange={(e) => setKeepUnlocked(e.target.checked)}
                    className="mt-0.5 w-4 h-4 rounded border-slate-300 text-slate-900"
                  />
                  <span>
                    Tetap buka akses ubah & hapus selama sesi ini (bisa dikunci kembali kapan saja di
                    sidebar)
                  </span>
                </label>
              )}

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors"
                >
                  <Unlock className="w-3.5 h-3.5" />
                  Verifikasi & Lanjutkan
                </button>
              </div>
            </form>
          ) : (
            <div className="space-y-5">
              {/* Status summary */}
              <div className="flex items-center justify-between gap-3 px-3.5 py-3 bg-slate-50 border border-slate-200 rounded-lg">
                <div>
                  <div className="text-xs font-semibold text-slate-900">
                    {!config.enabled
                      ? 'Proteksi PIN Nonaktif'
                      : isUnlocked
                      ? 'Akses Ubah/Hapus Terbuka (Sesi Ini)'
                      : 'Proteksi PIN Aktif & Terkunci'}
                  </div>
                  <div className="text-[11px] text-slate-500 mt-0.5">
                    {config.isDefaultPin
                      ? `Masih menggunakan PIN bawaan (${DEFAULT_AUTHORITY_PIN}).`
                      : `PIN global terpusat${config.updatedByName ? ` · diatur oleh ${config.updatedByName}` : ''}.`}
                  </div>
                </div>
                {config.enabled && isUnlocked && (
                  <button
                    type="button"
                    onClick={() => {
                      onLockSession();
                      setSuccessMsg('Akses edit dikunci kembali.');
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-amber-800 bg-amber-50 border border-amber-300 rounded-lg hover:bg-amber-100 whitespace-nowrap shrink-0"
                  >
                    <Lock className="w-3.5 h-3.5" />
                    Kunci Sekarang
                  </button>
                )}
              </div>

              <div className="bg-blue-50/80 border border-blue-200 rounded-lg px-3.5 py-2.5 text-[11px] text-blue-900 leading-relaxed">
                <strong>1 PIN Global untuk Semua Akun:</strong> Perubahan PIN oleh Admin Utama
                otomatis tersinkronisasi ke seluruh perangkat dan akun staf secara real-time.
              </div>

              {!canManagePin ? (
                <div className="bg-slate-50 border border-slate-200 rounded-lg px-3.5 py-3 text-xs text-slate-700 leading-relaxed">
                  Hanya <strong>Admin Utama</strong> yang dapat mengubah atau menonaktifkan PIN kunci
                  global. Hubungi Admin jika Anda memerlukan perubahan PIN.
                </div>
              ) : (
                <>
                  {/* Change PIN Form */}
                  <form onSubmit={(e) => void handleChangePinSubmit(e)} className="space-y-3">
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-900">
                      <KeyRound className="w-3.5 h-3.5 text-slate-500" />
                      Ubah PIN Global (Semua Akun)
                    </div>
                    <div className="grid grid-cols-1 gap-2.5">
                      <label className="flex items-center gap-2 text-[11px] text-slate-700 cursor-pointer select-none">
                        <input
                          type="checkbox"
                          checked={adminDirectReset}
                          onChange={(e) => {
                            setAdminDirectReset(e.target.checked);
                            setErrorMsg(null);
                          }}
                          className="w-3.5 h-3.5 rounded border-slate-300 text-slate-900"
                        />
                        <span>Reset langsung tanpa memasukkan PIN lama (khusus Admin)</span>
                      </label>
                      {!adminDirectReset && (
                        <div>
                          <label className="block text-[11px] font-medium text-slate-600 mb-1">
                            PIN Saat Ini
                          </label>
                          <input
                            type="password"
                            inputMode="numeric"
                            value={currentPin}
                            onChange={(e) => setCurrentPin(sanitizePin(e.target.value))}
                            placeholder={
                              config.isDefaultPin
                                ? `PIN awal: ${DEFAULT_AUTHORITY_PIN}`
                                : 'Masukkan PIN saat ini'
                            }
                            className="w-full px-3 py-2 text-xs font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-700"
                          />
                        </div>
                      )}
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        <div>
                          <label className="block text-[11px] font-medium text-slate-600 mb-1">
                            PIN Baru (4–6 angka)
                          </label>
                          <input
                            type="password"
                            inputMode="numeric"
                            value={newPin}
                            onChange={(e) => setNewPin(sanitizePin(e.target.value))}
                            placeholder="4–6 digit"
                            className="w-full px-3 py-2 text-xs font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-700"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-medium text-slate-600 mb-1">
                            Konfirmasi PIN Baru
                          </label>
                          <input
                            type="password"
                            inputMode="numeric"
                            value={confirmPin}
                            onChange={(e) => setConfirmPin(sanitizePin(e.target.value))}
                            placeholder="Ulangi PIN"
                            className="w-full px-3 py-2 text-xs font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-700"
                          />
                        </div>
                      </div>
                    </div>
                    <button
                      type="submit"
                      disabled={isSavingConfig}
                      className="w-full py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-50 transition-colors"
                    >
                      {isSavingConfig ? 'Menyimpan ke Cloud...' : 'Simpan PIN Global Baru'}
                    </button>
                  </form>

                  {/* Toggle Protection */}
                  <form
                    onSubmit={(e) => void handleToggleEnabled(e)}
                    className="pt-4 border-t border-slate-200 space-y-2.5"
                  >
                    <div className="text-xs font-semibold text-slate-900">
                      {config.enabled ? 'Nonaktifkan Proteksi PIN Global' : 'Aktifkan Proteksi PIN Global'}
                    </div>
                    {config.enabled ? (
                      <div className="flex flex-wrap sm:flex-nowrap items-center gap-2">
                        {!adminDirectReset && (
                          <input
                            type="password"
                            inputMode="numeric"
                            value={togglePin}
                            onChange={(e) => setTogglePin(sanitizePin(e.target.value))}
                            placeholder="Masukkan PIN untuk nonaktifkan"
                            className="flex-1 min-w-0 px-3 py-1.5 text-xs font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-700"
                          />
                        )}
                        <button
                          type="submit"
                          disabled={isSavingConfig}
                          className="px-3 py-1.5 text-xs font-medium text-red-700 bg-white border border-red-300 rounded-lg hover:bg-red-50 disabled:opacity-50 whitespace-nowrap shrink-0"
                        >
                          {isSavingConfig ? 'Menyimpan...' : 'Nonaktifkan'}
                        </button>
                      </div>
                    ) : (
                      <button
                        type="submit"
                        disabled={isSavingConfig}
                        className="w-full py-2 text-xs font-medium text-blue-700 bg-blue-50 border border-blue-200 rounded-lg hover:bg-blue-100 disabled:opacity-50 transition-colors"
                      >
                        {isSavingConfig ? 'Menyimpan...' : 'Aktifkan Kembali Proteksi PIN'}
                      </button>
                    )}
                  </form>
                </>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
