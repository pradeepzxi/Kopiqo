import path from 'node:path';
import { PDFDocument } from 'pdf-lib';

export const MAX_PDF_BYTES = 25 * 1024 * 1024; // 25 MB per PDF
export const MAX_PDF_COUNT = 10;
export const MAX_IMAGE_BYTES = 8 * 1024 * 1024; // 8 MB per screenshot/QR

export interface ValidatedImage {
  ext: 'png' | 'jpg' | 'webp';
  mimeType: 'image/png' | 'image/jpeg' | 'image/webp';
}

/**
 * Strips directory components and unsafe characters so filenames cannot cause
 * path traversal or header injection.
 */
export function sanitizeFileName(rawName: string, fallback = 'document'): string {
  const base = path.basename(rawName || fallback);
  const cleaned = base.replace(/[^a-zA-Z0-9._-]/g, '_').replace(/^\.+/, '');
  return (cleaned || fallback).slice(0, 120);
}

/**
 * Resolves a storage key under rootDir and enforces strict directory containment.
 */
export function safeResolvePrivatePath(rootDir: string, storageKey: string): string {
  const resolvedRoot = path.resolve(rootDir);
  const candidate = path.resolve(resolvedRoot, storageKey);
  if (!candidate.startsWith(resolvedRoot + path.sep)) {
    throw new Error('Unsafe storage path rejected');
  }
  return candidate;
}

/**
 * Verifies PDF magic bytes (%PDF-) and extracts authoritative page count on the server.
 */
export async function validatePdfBuffer(
  buffer: Buffer,
  fileName: string
): Promise<{ pageCount: number; sanitizedName: string }> {
  const sanitizedName = sanitizeFileName(fileName, 'document.pdf');

  if (!buffer || buffer.length === 0) {
    throw new Error(`Uploaded PDF "${sanitizedName}" is empty.`);
  }
  if (buffer.length > MAX_PDF_BYTES) {
    throw new Error(`PDF "${sanitizedName}" exceeds the 25 MB limit.`);
  }

  const head = buffer.subarray(0, Math.min(1024, buffer.length)).toString('latin1');
  if (!head.includes('%PDF-')) {
    throw new Error(`File "${sanitizedName}" does not have a valid PDF signature.`);
  }

  try {
    const doc = await PDFDocument.load(buffer, {
      ignoreEncryption: false,
      throwOnInvalidObject: false,
    });
    const pageCount = doc.getPageCount();
    if (pageCount <= 0) {
      throw new Error(`PDF "${sanitizedName}" has 0 readable pages.`);
    }
    return { pageCount, sanitizedName };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    if (/encrypt|password/i.test(message)) {
      try {
        const doc = await PDFDocument.load(buffer, { ignoreEncryption: true });
        const pageCount = doc.getPageCount();
        if (pageCount > 0) {
          return { pageCount, sanitizedName };
        }
      } catch {
        // Fall through
      }
      throw new Error(
        `PDF "${sanitizedName}" is password-protected. Please unlock it first.`
      );
    }
    throw new Error(`PDF "${sanitizedName}" is corrupted or unreadable.`);
  }
}

/**
 * Inspects actual image file magic bytes (PNG, JPEG, WEBP) to block spoofed files or SVG XSS.
 */
export function validateRasterImageBuffer(
  buffer: Buffer,
  fileName: string
): ValidatedImage & { sanitizedName: string } {
  const sanitizedName = sanitizeFileName(fileName, 'image.png');

  if (!buffer || buffer.length < 12) {
    throw new Error('Uploaded image file is empty or invalid.');
  }
  if (buffer.length > MAX_IMAGE_BYTES) {
    throw new Error('Uploaded image exceeds the 8 MB limit.');
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  const isPng =
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a;

  if (isPng) {
    return { ext: 'png', mimeType: 'image/png', sanitizedName };
  }

  // JPEG: FF D8 FF
  const isJpg = buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  if (isJpg) {
    return { ext: 'jpg', mimeType: 'image/jpeg', sanitizedName };
  }

  // WEBP: "RIFF" + 4 bytes + "WEBP"
  const isWebp =
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP';
  if (isWebp) {
    return { ext: 'webp', mimeType: 'image/webp', sanitizedName };
  }

  throw new Error(
    'Invalid image signature. Only genuine PNG, JPG, and WEBP images are allowed.'
  );
}
