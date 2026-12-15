import { PDFDocument } from 'pdf-lib';

export interface ParsedPdfResult {
  pageCount: number;
  title?: string;
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  return `${(kb / 1024).toFixed(2)} MB`;
}

/**
 * Parses a PDF File completely client-side using pdf-lib to extract exact page count.
 * Distinguishes between non-PDF files, password-protected PDFs, and corrupted PDFs.
 */
export async function parsePdfFile(file: File): Promise<ParsedPdfResult> {
  const isPdfExtension = file.name.toLowerCase().endsWith('.pdf');
  const isPdfMime = file.type === 'application/pdf' || file.type === '';

  if (!isPdfExtension && !isPdfMime) {
    throw new Error('Only .pdf files are supported.');
  }

  if (file.size === 0) {
    throw new Error('File is empty (0 bytes).');
  }

  if (file.size > 25 * 1024 * 1024) {
    throw new Error('File exceeds the 25 MB single-PDF limit.');
  }

  const buffer = await file.arrayBuffer();
  const headerBytes = new Uint8Array(buffer.slice(0, Math.min(1024, buffer.byteLength)));
  const headerAscii = String.fromCharCode(...headerBytes);

  if (!headerAscii.includes('%PDF-')) {
    throw new Error('Invalid or corrupted PDF header. Please export a fresh PDF.');
  }

  try {
    const doc = await PDFDocument.load(buffer, {
      ignoreEncryption: false,
      throwOnInvalidObject: false,
    });
    const pageCount = doc.getPageCount();
    if (pageCount <= 0) {
      throw new Error('PDF contains 0 readable pages.');
    }
    return { pageCount, title: doc.getTitle() };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    const looksEncrypted = /encrypt|password/i.test(message);

    if (looksEncrypted) {
      // Retry with ignoreEncryption for owner-protected (print-allowed) university PDFs
      try {
        const doc = await PDFDocument.load(buffer, { ignoreEncryption: true });
        const pageCount = doc.getPageCount();
        if (pageCount > 0) {
          return { pageCount, title: doc.getTitle() };
        }
      } catch {
        // Fall through to user-friendly error
      }
      throw new Error(
        'PDF is password-protected. Please unlock or re-export as an unencrypted PDF.'
      );
    }

    throw new Error(
      'Unable to read PDF pages (corrupted or unsupported structure).'
    );
  }
}
