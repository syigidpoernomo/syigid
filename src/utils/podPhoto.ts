export const MAX_POD_DATA_URL_LENGTH = 220_000;

/**
 * Compresses an uploaded/captured image file into a compact JPEG data URL
 * safe for storing in Firestore shipment documents (<< 1MB limit).
 */
export async function compressPodPhotoFile(file: File): Promise<string> {
  if (!file.type.startsWith('image/')) {
    throw new Error('File yang dipilih harus berupa gambar (JPG, PNG, atau WebP).');
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Gambar tidak dapat dibaca. Coba ambil foto ulang.'));
      el.src = objectUrl;
    });

    const targetSteps: Array<{ maxDim: number; quality: number }> = [
      { maxDim: 800, quality: 0.68 },
      { maxDim: 640, quality: 0.56 },
      { maxDim: 500, quality: 0.48 },
    ];

    for (const step of targetSteps) {
      const ratio = Math.min(1, step.maxDim / Math.max(img.width || 1, img.height || 1));
      const w = Math.max(1, Math.round((img.width || 1) * ratio));
      const h = Math.max(1, Math.round((img.height || 1) * ratio));
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Browser tidak mendukung kompresi foto.');
      ctx.drawImage(img, 0, 0, w, h);
      const dataUrl = canvas.toDataURL('image/jpeg', step.quality);
      if (dataUrl.length <= MAX_POD_DATA_URL_LENGTH) {
        return dataUrl;
      }
    }

    throw new Error('Ukuran foto terlalu besar. Coba ambil foto dengan resolusi lebih rendah.');
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export function isSafePodPhotoUrl(url?: string | null): boolean {
  if (!url) return false;
  return (
    /^data:image\/(jpeg|jpg|png|webp);base64,/i.test(url) &&
    url.length <= MAX_POD_DATA_URL_LENGTH + 20_000
  );
}
