const ALLOWED_IMAGE_MIME = new Set(['image/png', 'image/jpeg', 'image/jpg', 'image/webp']);
const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;
const MAX_DATA_URL_LENGTH = 600_000;

/**
 * Validates an uploaded PNG/JPEG/WEBP file and normalizes it into a compact PNG data URL
 * so transparency is preserved for stamps/signatures and QR codes stay crisp across PDFs.
 */
export async function fileToNormalizedPngDataUrl(
  file: File,
  maxDim = 480
): Promise<string> {
  if (!file) {
    throw new Error('No file selected.');
  }
  const mime = (file.type || '').toLowerCase();
  if (mime && !ALLOWED_IMAGE_MIME.has(mime)) {
    throw new Error('Please choose a PNG, JPEG, or WEBP image.');
  }
  if (file.size > MAX_UPLOAD_BYTES) {
    throw new Error('Image size must be under 5 MB.');
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Could not decode selected image.'));
      el.src = objectUrl;
    });

    const scale = Math.min(1, maxDim / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
    const width = Math.max(1, Math.round((img.naturalWidth || maxDim) * scale));
    const height = Math.max(1, Math.round((img.naturalHeight || maxDim) * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Canvas 2D context is unavailable.');
    }
    ctx.drawImage(img, 0, 0, width, height);

    let dataUrl = canvas.toDataURL('image/png');
    if (dataUrl.length > MAX_DATA_URL_LENGTH) {
      // Fall back to compressed JPEG when a photo upload is large
      dataUrl = canvas.toDataURL('image/jpeg', 0.85);
    }
    if (dataUrl.length > MAX_DATA_URL_LENGTH) {
      throw new Error('Normalized image is still too large. Please use a smaller image.');
    }
    return dataUrl;
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export async function generateUpiQrDataUrl(
  upiId?: string | null,
  payeeName?: string | null,
  amountStr?: string | null
): Promise<string | null> {
  const cleanUpi = upiId?.trim();
  if (!cleanUpi) return null;

  const params = new URLSearchParams({
    pa: cleanUpi,
    pn: (payeeName || 'Zivanta').trim(),
    cu: 'INR'
  });
  const num = Number(amountStr);
  if (amountStr && Number.isFinite(num) && num > 0) {
    params.set('am', num.toFixed(2));
  }
  const uri = `upi://pay?${params.toString()}`;
  try {
    const { default: QRCode } = await import('qrcode');
    return await QRCode.toDataURL(uri, {
      errorCorrectionLevel: 'M',
      margin: 1,
      width: 180
    });
  } catch {
    return null;
  }
}
