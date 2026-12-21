import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, Type, ThinkingLevel } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const MODEL_NAME = 'gemini-4-hydrogen';

function getAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY belum dikonfigurasi di server.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

async function withRetry<T>(fn: () => Promise<T>, maxAttempts = 2): Promise<T> {
  let lastError: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await fn();
    } catch (err: any) {
      lastError = err;
      const status = err?.status || err?.code;
      const isRetryable = status === 503 || status === 500 || status === 502;
      if (!isRetryable || attempt === maxAttempts) {
        throw err;
      }
      await new Promise((resolve) => setTimeout(resolve, attempt * 600));
    }
  }
  throw lastError;
}

function formatGeminiError(err: any): { status: number; message: string } {
  const rawMessage = String(err?.message || err || 'Gagal memproses permintaan AI.');
  const status = Number(err?.status) || 500;

  if (rawMessage.includes('API_KEY_INVALID') || rawMessage.includes('PERMISSION_DENIED') || status === 403) {
    return {
      status: 403,
      message: 'Kunci API Gemini tidak valid atau ditolak. Periksa pengaturan di panel Settings > Secrets.',
    };
  }
  if (rawMessage.includes('RESOURCE_EXHAUSTED') || status === 429) {
    return {
      status: 429,
      message: 'Kuota API Gemini sedang penuh. Coba lagi sebentar atau periksa tier kunci API di Settings > Secrets.',
    };
  }
  if (rawMessage.includes('GEMINI_API_KEY')) {
    return { status: 500, message: rawMessage };
  }
  return { status: status >= 400 && status < 600 ? status : 500, message: rawMessage };
}

interface CatalogItemInput {
  id: string;
  barcode: string;
  plu: string;
  namaBarang: string;
  sisa: number;
  totalItem: number;
}

interface DateConfigInput {
  dcAwalDate: string;
  dcTambahanDates: string[];
  ibtDates: string[];
  outDates: string[];
}

async function createServer() {
  const app = express();
  app.use(express.json({ limit: '15mb' }));

  // Health check
  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true });
  });

  // Short cooldown cache when Maps Static API is not activated/blocked on the project key, preventing repeated 403 upstream spam
  let staticMapUnavailableCache: {
    expiresAt: number;
    errorCode: string;
    error: string;
    activationUrl?: string;
  } | null = null;
  const STATIC_MAP_COOLDOWN_MS = 5 * 60 * 1000;
  const STATIC_MAP_ACTIVATION_URL =
    'https://console.cloud.google.com/apis/library/static-maps-backend.googleapis.com';

  // 0. Google Maps Static API proxy for Transporter route PNG/PDF export (avoids canvas CORS taint; never cached permanently)
  app.post('/api/maps/static-route', async (req: Request, res: Response) => {
    try {
      const apiKey =
        process.env.VITE_GOOGLE_MAPS_API_KEY || process.env.GOOGLE_MAPS_API_KEY || '';
      if (!apiKey) {
        return res.status(200).json({
          available: false,
          error: 'Google Maps API Key belum dikonfigurasi di server.',
          errorCode: 'NO_API_KEY',
        });
      }

      const {
        originLat,
        originLng,
        destLat,
        destLng,
        currentLat,
        currentLng,
        encodedPolyline,
        maptype = 'roadmap',
        forceRefresh = false,
      } = req.body as {
        originLat?: number;
        originLng?: number;
        destLat?: number;
        destLng?: number;
        currentLat?: number;
        currentLng?: number;
        encodedPolyline?: string;
        maptype?: string;
        forceRefresh?: boolean;
      };

      const isValidLat = (v: unknown): v is number =>
        typeof v === 'number' && Number.isFinite(v) && v >= -90 && v <= 90;
      const isValidLng = (v: unknown): v is number =>
        typeof v === 'number' && Number.isFinite(v) && v >= -180 && v <= 180;

      if (
        !isValidLat(originLat) ||
        !isValidLng(originLng) ||
        !isValidLat(destLat) ||
        !isValidLng(destLng)
      ) {
        return res.status(400).json({
          error: 'Koordinat titik asal dan tujuan tidak valid.',
        });
      }

      if (forceRefresh) {
        staticMapUnavailableCache = null;
      } else if (staticMapUnavailableCache && Date.now() < staticMapUnavailableCache.expiresAt) {
        return res.status(200).json({
          available: false,
          error: staticMapUnavailableCache.error,
          errorCode: staticMapUnavailableCache.errorCode,
          activationUrl: staticMapUnavailableCache.activationUrl,
          quotaExceeded: false,
        });
      }

      const safeMapType =
        maptype === 'hybrid' || maptype === 'satellite' || maptype === 'terrain'
          ? maptype
          : 'roadmap';

      const params = new URLSearchParams({
        size: '640x360',
        scale: '2',
        format: 'png',
        maptype: safeMapType,
        language: 'id',
        region: 'ID',
        key: apiKey,
      });

      const oCoord = `${originLat.toFixed(6)},${originLng.toFixed(6)}`;
      const dCoord = `${destLat.toFixed(6)},${destLng.toFixed(6)}`;

      // Markers: A = Origin (slate), B = Destination (emerald), optional K = Courier GPS (blue)
      params.append('markers', `color:0x0f172a|label:A|${oCoord}`);
      params.append('markers', `color:0x047857|label:B|${dCoord}`);

      if (isValidLat(currentLat) && isValidLng(currentLng) && (currentLat !== 0 || currentLng !== 0)) {
        params.append(
          'markers',
          `size:mid|color:0x1d4ed8|label:K|${currentLat.toFixed(6)},${currentLng.toFixed(6)}`
        );
      }

      const cleanPoly =
        typeof encodedPolyline === 'string' && encodedPolyline.trim().length > 0
          ? encodedPolyline.trim().slice(0, 6000)
          : '';

      if (cleanPoly) {
        params.append('path', `color:0x1d4ed8ff|weight:5|enc:${cleanPoly}`);
      } else {
        params.append('path', `color:0x1d4ed8ff|weight:4|geodesic:true|${oCoord}|${dCoord}`);
      }

      // Forward browser Referer/Origin when present so HTTP-referrer-restricted Maps API keys can authenticate
      const upstreamHeaders: Record<string, string> = {};
      const rawRef = String(req.headers.referer || req.headers.origin || '').trim();
      if (/^https?:\/\//i.test(rawRef)) {
        upstreamHeaders.Referer = rawRef;
      }

      const staticUrl = `https://maps.googleapis.com/maps/api/staticmap?${params.toString()}`;
      const upstream = await fetch(staticUrl, { headers: upstreamHeaders });

      if (!upstream.ok) {
        const rawErrText = await upstream.text().catch(() => '');
        const safeErrText = rawErrText.split(apiKey).join('[REDACTED]').trim();
        const lowerErr = safeErrText.toLowerCase();
        const quotaHit =
          upstream.status === 429 ||
          lowerErr.includes('quota') ||
          safeErrText.includes('OVER_QUERY_LIMIT');
        const isRefererBlocked =
          lowerErr.includes('referer') || lowerErr.includes('referrer');
        const isApiNotEnabled =
          lowerErr.includes('not activated') ||
          lowerErr.includes('not authorized') ||
          lowerErr.includes('static-maps-backend');
        const isBillingError = lowerErr.includes('billing');

        if (quotaHit) {
          return res.status(429).json({
            available: false,
            error: 'Kuota Google Maps Static API sedang penuh.',
            errorCode: 'QUOTA',
            quotaExceeded: true,
            status: upstream.status,
          });
        }

        let errorCode = `HTTP_${upstream.status}`;
        let userMessage = 'Gambar peta statis belum tersedia dari Google Maps saat ini.';
        let activationUrl: string | undefined;

        if (isRefererBlocked) {
          errorCode = 'REFERER_BLOCKED';
          userMessage =
            'API key membatasi akses server proxy untuk gambar statis (pembatasan HTTP Referrer).';
        } else if (isApiNotEnabled) {
          errorCode = 'API_NOT_ACTIVATED';
          userMessage =
            'Maps Static API belum diaktifkan pada proyek Google Cloud API key Anda.';
          activationUrl = STATIC_MAP_ACTIVATION_URL;
        } else if (isBillingError) {
          errorCode = 'BILLING';
          userMessage =
            'Billing belum aktif pada proyek Google Cloud untuk Maps Static API.';
        }

        // Cache known configuration blocks briefly so the client uses the live interactive map smoothly without spamming Google/logs
        if (isApiNotEnabled || isRefererBlocked || isBillingError) {
          staticMapUnavailableCache = {
            expiresAt: Date.now() + STATIC_MAP_COOLDOWN_MS,
            errorCode,
            error: userMessage,
            activationUrl,
          };
          return res.status(200).json({
            available: false,
            error: userMessage,
            errorCode,
            activationUrl,
            quotaExceeded: false,
          });
        }

        return res.status(502).json({
          available: false,
          error: userMessage,
          errorCode,
          quotaExceeded: false,
          status: upstream.status,
        });
      }

      const contentType = upstream.headers.get('content-type') || 'image/png';
      if (!contentType.startsWith('image/')) {
        return res.status(200).json({
          available: false,
          error: 'Google Maps Static API tidak mengembalikan gambar peta.',
          errorCode: 'INVALID_CONTENT_TYPE',
        });
      }

      staticMapUnavailableCache = null;
      const arrayBuf = await upstream.arrayBuffer();
      res.setHeader('Content-Type', contentType);
      res.setHeader('Cache-Control', 'no-store');
      return res.send(Buffer.from(arrayBuf));
    } catch (err) {
      console.error('[Maps static-route proxy error]', err);
      return res.status(500).json({
        error: 'Gagal memuat gambar rute dari Google Maps Static API.',
      });
    }
  });

  // 1. AI Stock Auto-Input Parser (Text & Multimodal Image)
  app.post('/api/ai/parse-stock', async (req: Request, res: Response) => {
    try {
      const {
        rawText = '',
        imageBase64,
        imageMimeType,
        existingCatalog = [],
        dateConfig,
        mode = 'auto',
      } = req.body as {
        rawText?: string;
        imageBase64?: string;
        imageMimeType?: string;
        existingCatalog?: CatalogItemInput[];
        dateConfig?: DateConfigInput;
        mode?: 'auto' | 'inbound' | 'outbound' | 'opname';
      };

      if (!rawText.trim() && !imageBase64) {
        return res.status(400).json({
          error: 'Masukkan teks data mentah atau unggah gambar surat jalan/nota terlebih dahulu.',
        });
      }

      const ai = getAiClient();

      const catalogContext =
        existingCatalog.length > 0
          ? existingCatalog
              .slice(0, 120)
              .map(
                (item) =>
                  `- id="${item.id}" | barcode="${item.barcode}" | plu="${item.plu}" | nama="${item.namaBarang}" | sisa=${item.sisa}`
              )
              .join('\n')
          : '(Belum ada barang di katalog)';

      const datesContext = dateConfig
        ? `Kolom Tanggal Aktif di Kartu Stok:
- ALOKASI DC AWAL: ${dateConfig.dcAwalDate}
- ALOKASI DC TAMBAHAN: ${dateConfig.dcTambahanDates.join(', ')}
- ALOKASI IBT: ${dateConfig.ibtDates.join(', ')}
- OUT (Barang Keluar): ${dateConfig.outDates.join(', ')}`
        : '';

      const modeHint: Record<string, string> = {
        auto: 'Deteksi jenis transaksi secara otomatis dari konteks (DC_AWAL, DC_TAMBAHAN, IBT, OUT, SALES, FISIK, SOH).',
        inbound: 'Prioritaskan transaksi barang masuk (DC_AWAL, DC_TAMBAHAN, atau IBT) kecuali teks secara eksplisit menyebut keluar/out/sales.',
        outbound: 'Prioritaskan transaksi barang keluar (OUT) kecuali teks secara eksplisit menyebut alokasi masuk/opname.',
        opname: 'Prioritaskan data stok opname / perhitungan fisik (FISIK, SOH, atau SALES) dengan modeValue="SET".',
      };

      const systemInstruction = `Anda adalah sistem AI pengelola Kartu Stok Gudang ritel Indonesia (format TEMPLATE KARTU STOCK: BARCODE, PLU, NAMA BARANG, ALOKASI DC AWAL, ALOKASI DC TAMBAHAN, ALOKASI IBT, OUT, SALES, FISIK, SOH).
Tugas Anda adalah mengubah data mentah (pesan WhatsApp, catatan gudang, copy-paste Excel/CSV, atau foto surat jalan/struk) menjadi entri terstruktur yang 100% bebas typo dan bebas kesalahan qty.

ATURAN KETAT:
1. Pencocokan Katalog Anti-Typo:
   - Selalu cocokkan barang dari input mentah ke daftar katalog eksisting berdasarkan BARCODE, PLU, atau kemiripan NAMA BARANG (meskipun ada typo, singkatan, atau huruf besar/kecil berbeda).
   - Jika cocok dengan katalog, wajib isi "matchedItemId" dengan id katalog, "isNewItem": false, serta gunakan barcode, plu, dan namaBarang standar dari katalog. Jelaskan perbaikan typo di field "note".
   - Jika barang benar-benar baru, isi "matchedItemId": "", "isNewItem": true, bersihkan barcode (hanya angka), bersihkan PLU, dan standarkan "namaBarang" dalam HURUF KAPITAL rapi.
2. Jumlah (qty):
   - Wajib berupa bilangan bulat non-negatif (integer >= 0). Konversi satuan jika disebut jelas (misal "1 lusin" = 12, "2 karton @10" = 20) dan tuliskan perhitungannya di "note".
   - Jangan pernah mengarang angka jika tidak terbaca jelas; tandai confidence="LOW" dan tulis peringatan di "warning".
3. Jenis Transaksi (actionType):
   - "DC_AWAL": Alokasi awal dari DC / stok awal.
   - "DC_TAMBAHAN": Tambahan pengiriman/alokasi dari DC.
   - "IBT": Transfer antar toko / Inter-Branch Transfer masuk.
   - "OUT": Barang keluar / kirim ke toko / ambil barang / pengeluaran.
   - "SALES": Penjualan kasir / terjual.
   - "FISIK": Hasil hitung fisik / stock opname.
   - "SOH": Stock On Hand sistem.
4. Tanggal (dateSlot):
   - Format DD/MM/YY (contoh "01/07/26").
   - Untuk DC_TAMBAHAN, IBT, atau OUT: cocokkan dengan salah satu kolom tanggal aktif bila sesuai atau dekat, atau gunakan tanggal yang disebut di data mentah dalam format DD/MM/YY. Jika tidak disebut tanggal, gunakan slot tanggal pertama yang relevan dari kolom aktif.
   - Untuk SALES, FISIK, SOH, atau DC_AWAL, gunakan string kosong "" atau tanggal DC awal.
5. Mode Nilai (modeValue):
   - Gunakan "ADD" untuk penambahan barang masuk/keluar harian (DC_TAMBAHAN, IBT, OUT, SALES).
   - Gunakan "SET" untuk DC_AWAL, FISIK, SOH, atau jika teks eksplisit menyatakan "ubah jadi / set menjadi / total sekarang".
6. Peringatan Human-Error (warning):
   - Jika actionType="OUT" dan qty melebihi sisa stok katalog saat ini, wajib isi "warning" dengan pesan jelas (misal: "Qty keluar (12) melebihi sisa stok saat ini (5)").
   - Jika barcode/PLU tidak lengkap pada barang baru, beri peringatan singkat agar pengguna memeriksa.
7. Seluruh teks summary, note, dan warning wajib berbahasa Indonesia yang ringkas dan jelas.`;

      const promptText = `${modeHint[mode] || modeHint.auto}

${datesContext}

Katalog Barang Eksisting:
${catalogContext}

Data Mentah dari Pengguna:
${rawText.trim() || '(Lihat gambar terlampir untuk mengekstrak seluruh baris barang dan jumlah qty)'}`;

      const parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> = [];
      if (imageBase64 && imageMimeType) {
        const cleanBase64 = imageBase64.includes(',') ? imageBase64.split(',')[1] : imageBase64;
        parts.push({
          inlineData: {
            mimeType: imageMimeType,
            data: cleanBase64,
          },
        });
      }
      parts.push({ text: promptText });

      const response = await withRetry(() =>
        ai.models.generateContent({
          model: MODEL_NAME,
          contents: { parts },
          config: {
            systemInstruction,
            maxOutputTokens: 16384,
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                summary: {
                  type: Type.STRING,
                  description: 'Ringkasan 1 kalimat hasil ekstraksi data dalam bahasa Indonesia.',
                },
                entries: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      matchedItemId: { type: Type.STRING },
                      isNewItem: { type: Type.BOOLEAN },
                      barcode: { type: Type.STRING },
                      plu: { type: Type.STRING },
                      namaBarang: { type: Type.STRING },
                      actionType: {
                        type: Type.STRING,
                        enum: ['DC_AWAL', 'DC_TAMBAHAN', 'IBT', 'OUT', 'SALES', 'FISIK', 'SOH'],
                      },
                      dateSlot: { type: Type.STRING },
                      qty: { type: Type.INTEGER },
                      modeValue: { type: Type.STRING, enum: ['ADD', 'SET'] },
                      confidence: { type: Type.STRING, enum: ['HIGH', 'MEDIUM', 'LOW'] },
                      note: { type: Type.STRING },
                      warning: { type: Type.STRING },
                    },
                    required: [
                      'matchedItemId',
                      'isNewItem',
                      'barcode',
                      'plu',
                      'namaBarang',
                      'actionType',
                      'dateSlot',
                      'qty',
                      'modeValue',
                      'confidence',
                      'note',
                      'warning',
                    ],
                  },
                },
              },
              required: ['summary', 'entries'],
            },
          },
        })
      );

      const finishReason = response.candidates?.[0]?.finishReason;
      if (finishReason === 'MAX_TOKENS') {
        return res.status(413).json({
          error:
            'Jumlah barang terlalu banyak dalam satu permintaan AI. Gunakan impor langsung CSV/Excel atau kirim dalam bagian yang lebih kecil.',
        });
      }

      const rawJson = (response.text ?? '{}').trim();
      let parsed: unknown;
      try {
        parsed = JSON.parse(rawJson);
      } catch {
        return res.status(502).json({
          error:
            'Output AI terpotong atau tidak lengkap untuk jumlah baris ini. Coba ulangi atau gunakan impor CSV/Excel langsung.',
        });
      }
      return res.json(parsed);
    } catch (err: any) {
      console.error('[AI parse-stock error]', err);
      const formatted = formatGeminiError(err);
      return res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // 2. AI Stock Audit & Anomaly Detector
  app.post('/api/ai/audit-stock', async (req: Request, res: Response) => {
    try {
      const { items = [] } = req.body as {
        items: Array<{
          no: number;
          barcode: string;
          plu: string;
          namaBarang: string;
          totalAlokasiDc: number;
          totalAlokasiIbt: number;
          totalItem: number;
          totalOut: number;
          sisa: number;
          sales: number | null;
          fisik: number | null;
          latestFisik?: number | null;
          soh: number | null;
          computedSoh?: number;
          selisih: number;
        }>;
      };

      if (!Array.isArray(items) || items.length === 0) {
        return res.status(400).json({ error: 'Tidak ada data kartu stok untuk diaudit.' });
      }

      const ai = getAiClient();
      const snapshot = items
        .slice(0, 150)
        .map(
          (i) =>
            `#${i.no} | PLU:${i.plu} | Barcode:${i.barcode} | ${i.namaBarang} | TotalItem:${i.totalItem} | Out:${i.totalOut} | Sisa:${i.sisa} | Sales:${i.sales ?? '-'} | Fisik:${i.latestFisik ?? i.fisik ?? '-'} | SOH:${i.computedSoh ?? i.soh ?? '-'} | Selisih:${i.selisih}`
        )
        .join('\n');

      const response = await withRetry(() =>
        ai.models.generateContent({
          model: MODEL_NAME,
          contents: `Lakukan audit ketelitian kartu stok berikut. Identifikasi anomali nyata seperti selisih negatif/positif, fisik belum diisi sementara SOH terisi, sisa stok kritis (<= 3 atau negatif), atau duplikasi barcode/PLU.

Data Kartu Stok:
${snapshot}`,
          config: {
            systemInstruction:
              'Anda auditor inventaris ritel profesional. Berikan temuan berbasis data nyata dari tabel (jangan mengarang SKU). Bahasa Indonesia yang lugas dan operasional.',
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                headline: { type: Type.STRING },
                findings: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      severity: { type: Type.STRING, enum: ['CRITICAL', 'WARNING', 'INFO'] },
                      skuLabel: { type: Type.STRING },
                      issue: { type: Type.STRING },
                      recommendation: { type: Type.STRING },
                    },
                    required: ['severity', 'skuLabel', 'issue', 'recommendation'],
                  },
                },
              },
              required: ['headline', 'findings'],
            },
          },
        })
      );

      const parsed = JSON.parse((response.text ?? '{}').trim());
      return res.json(parsed);
    } catch (err: any) {
      console.error('[AI audit-stock error]', err);
      const formatted = formatGeminiError(err);
      return res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // Dev vs Prod static serving
  if (process.env.NODE_ENV !== 'production') {
    const viteReady = (async () => {
      const { createServer: createViteServer } = await import('vite');
      const vite = await createViteServer({
        server: { middlewareMode: true, allowedHosts: true },
        appType: 'spa',
      });
      return vite.middlewares;
    })().catch((err) => {
      console.error('Failed to initialize Vite dev middleware:', err);
      throw err;
    });

    app.use(async (req: Request, res: Response, next) => {
      try {
        const middlewares = await viteReady;
        middlewares(req, res, next);
      } catch (err) {
        next(err);
      }
    });
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`KartuStok AI server listening on http://0.0.0.0:${PORT}`);
  });
}

createServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
