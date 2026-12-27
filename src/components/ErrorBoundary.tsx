import React from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

interface ErrorBoundaryProps {
  children: React.ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  isChunkError: boolean;
  message: string;
}

const CHUNK_RELOAD_KEY = 'eventapps_chunk_reload_at';

function isDynamicImportError(message: string): boolean {
  const lower = (message || '').toLowerCase();
  return (
    lower.includes('failed to fetch dynamically imported module') ||
    lower.includes('importing a module script failed') ||
    lower.includes('error loading dynamically imported module') ||
    lower.includes('loading chunk') ||
    lower.includes('chunkloaderror')
  );
}

export class ErrorBoundary extends React.Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, isChunkError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    const rawMsg = error.message || 'Terjadi kesalahan yang tidak terduga.';
    if (isDynamicImportError(rawMsg)) {
      return {
        hasError: true,
        isChunkError: true,
        message:
          'Aplikasi baru saja diperbarui di server (atau koneksi internet sempat terputus). Muat ulang halaman untuk mengambil versi terbaru.',
      };
    }
    let readable = rawMsg;
    try {
      const parsed = JSON.parse(rawMsg) as { error?: string; path?: string };
      if (parsed && parsed.error) {
        readable = `Akses database gagal (${parsed.path || 'Firestore'}): ${parsed.error}`;
      }
    } catch {
      // keep raw message
    }
    return { hasError: true, isChunkError: false, message: readable };
  }

  componentDidCatch(error: Error) {
    console.error('Application ErrorBoundary caught:', error);
    if (isDynamicImportError(error.message || '')) {
      try {
        const last = Number(sessionStorage.getItem(CHUNK_RELOAD_KEY) || '0');
        if (Date.now() - last > 15000) {
          sessionStorage.setItem(CHUNK_RELOAD_KEY, String(Date.now()));
          window.location.reload();
        }
      } catch {
        // Ignore storage errors and keep manual reload button visible
      }
    }
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
          <div className="max-w-md w-full bg-white border border-slate-200 rounded-xl p-6 shadow-sm space-y-4">
            <div className="flex items-start gap-3">
              <div className="p-2 rounded-lg bg-red-50 text-red-600 shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <h2 className="text-base font-semibold text-slate-900">
                  {this.state.isChunkError
                    ? 'Pembaruan Aplikasi Tersedia'
                    : 'Terjadi Kendala Sinkronisasi'}
                </h2>
                <p className="text-xs text-slate-600 mt-1 break-words">{this.state.message}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                try {
                  sessionStorage.removeItem(CHUNK_RELOAD_KEY);
                } catch {
                  // ignore
                }
                this.setState({ hasError: false, isChunkError: false, message: '' });
                window.location.reload();
              }}
              className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Muat Ulang Aplikasi
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
