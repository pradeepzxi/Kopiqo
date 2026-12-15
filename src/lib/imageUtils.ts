const ALLOWED_SCREENSHOT_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/jpg',
  'image/webp',
]);

const ALLOWED_QR_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/jpg',
  'image/webp',
  'image/svg+xml',
]);

export interface ProcessedImage {
  fileName: string;
  fileSizeBytes: number;
  mimeType: string;
  dataUrl: string;
}

function readAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('Could not read the uploaded image.'));
    reader.readAsDataURL(file);
  });
}

function decodeImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const element = new Image();
    element.onload = () => resolve(element);
    element.onerror = () =>
      reject(new Error('Image appears corrupted or unreadable.'));
    element.src = src;
  });
}

/**
 * Validates and compresses student UPI payment screenshots (JPEG) so previews stay
 * crisp in Admin without exceeding browser localStorage quotas.
 */
export async function processPaymentScreenshot(file: File): Promise<ProcessedImage> {
  if (!ALLOWED_SCREENSHOT_TYPES.has(file.type.toLowerCase())) {
    throw new Error('Upload a valid screenshot image (PNG, JPG, or WEBP).');
  }

  if (file.size === 0) {
    throw new Error('Uploaded image file is empty.');
  }

  if (file.size > 10 * 1024 * 1024) {
    throw new Error('Screenshot file is too large (max 10 MB).');
  }

  const rawDataUrl = await readAsDataUrl(file);
  const img = await decodeImage(rawDataUrl);

  const maxDimension = 1080;
  let targetWidth = img.naturalWidth || img.width;
  let targetHeight = img.naturalHeight || img.height;

  if (targetWidth > maxDimension || targetHeight > maxDimension) {
    const scale = Math.min(maxDimension / targetWidth, maxDimension / targetHeight);
    targetWidth = Math.round(targetWidth * scale);
    targetHeight = Math.round(targetHeight * scale);
  }

  const canvas = document.createElement('canvas');
  canvas.width = targetWidth;
  canvas.height = targetHeight;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return {
      fileName: file.name,
      fileSizeBytes: file.size,
      mimeType: file.type,
      dataUrl: rawDataUrl,
    };
  }

  ctx.drawImage(img, 0, 0, targetWidth, targetHeight);
  const compressedDataUrl = canvas.toDataURL('image/jpeg', 0.82);

  return {
    fileName: file.name,
    fileSizeBytes: file.size,
    mimeType: 'image/jpeg',
    dataUrl: compressedDataUrl,
  };
}

/**
 * Validates and preserves crispness (lossless PNG / SVG) for the Admin-uploaded Payment QR image.
 */
export async function processQrImageUpload(file: File): Promise<ProcessedImage> {
  const mime = file.type.toLowerCase();
  const isSvg = mime === 'image/svg+xml' || file.name.toLowerCase().endsWith('.svg');

  if (!ALLOWED_QR_TYPES.has(mime) && !isSvg) {
    throw new Error('Upload a valid QR image (PNG, JPG, WEBP, or SVG).');
  }

  if (file.size === 0) {
    throw new Error('Uploaded QR file is empty.');
  }

  if (file.size > 8 * 1024 * 1024) {
    throw new Error('QR image file exceeds 8 MB.');
  }

  const rawDataUrl = await readAsDataUrl(file);
  if (isSvg) {
    return {
      fileName: file.name,
      fileSizeBytes: file.size,
      mimeType: 'image/svg+xml',
      dataUrl: rawDataUrl,
    };
  }

  const img = await decodeImage(rawDataUrl);
  const maxDimension = 768;
  let targetWidth = img.naturalWidth || img.width;
  let targetHeight = img.naturalHeight || img.height;

  if (targetWidth > maxDimension || targetHeight > maxDimension) {
    const scale = Math.min(maxDimension / targetWidth, maxDimension / targetHeight);
    targetWidth = Math.round(targetWidth * scale);
    targetHeight = Math.round(targetHeight * scale);
  }

  const canvas = document.createElement('canvas');
  canvas.width = targetWidth;
  canvas.height = targetHeight;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return {
      fileName: file.name,
      fileSizeBytes: file.size,
      mimeType: mime,
      dataUrl: rawDataUrl,
    };
  }

  ctx.drawImage(img, 0, 0, targetWidth, targetHeight);
  // Use PNG for crisp QR edges without JPEG ringing
  const pngDataUrl = canvas.toDataURL('image/png');

  return {
    fileName: file.name,
    fileSizeBytes: file.size,
    mimeType: 'image/png',
    dataUrl: pngDataUrl,
  };
}
