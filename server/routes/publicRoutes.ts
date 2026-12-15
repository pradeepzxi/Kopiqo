import crypto from 'node:crypto';
import express, { type NextFunction, type Request, type Response } from 'express';
import multer from 'multer';
import { calculateOrderBill } from '../../src/lib/pricing.js';
import {
  evaluateSlot,
  isSlotCompatibleWithDropType,
} from '../../src/lib/slots.js';
import type {
  BindingType,
  ColorMode,
  DropType,
  PaperSize,
  PrintSides,
  PrintSpec,
  UploadedPdfFile,
} from '../../src/types/kopiqo.js';
import { hashSha256 } from '../config.js';
import {
  type StoredFileMeta,
  type StoredOrderRow,
  deletePrivateFile,
  getAllOrdersFromDb,
  getOrderByIdFromDb,
  getPersistenceInfo,
  getPricingFromDb,
  getPrivateBucketName,
  getSlotsFromDb,
  insertOrderInDb,
  readPrivateFile,
  savePrivateFile,
} from '../db.js';
import {
  MAX_PDF_BYTES,
  MAX_PDF_COUNT,
  validatePdfBuffer,
  validateRasterImageBuffer,
} from '../fileSecurity.js';

const router = express.Router();

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_PDF_BYTES,
    files: MAX_PDF_COUNT + 1,
    fields: 10,
    fieldSize: 256 * 1024,
  },
});

const VALID_COLORS = new Set<ColorMode>(['bw', 'color']);
const VALID_SIDES = new Set<PrintSides>(['simplex', 'duplex']);
const VALID_PAPERS = new Set<PaperSize>(['A4', 'A3']);
const VALID_BINDINGS = new Set<BindingType>(['none', 'staple', 'spiral', 'folder']);

function sanitizeSpec(raw: unknown): PrintSpec {
  const input = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const colorMode: ColorMode = VALID_COLORS.has(input.colorMode as ColorMode)
    ? (input.colorMode as ColorMode)
    : 'bw';
  const sides: PrintSides = VALID_SIDES.has(input.sides as PrintSides)
    ? (input.sides as PrintSides)
    : 'duplex';
  const paperSize: PaperSize = VALID_PAPERS.has(input.paperSize as PaperSize)
    ? (input.paperSize as PaperSize)
    : 'A4';
  const binding: BindingType = VALID_BINDINGS.has(input.binding as BindingType)
    ? (input.binding as BindingType)
    : 'none';
  const copiesNum = Number(input.copies);
  const copies = Number.isFinite(copiesNum)
    ? Math.max(1, Math.min(99, Math.floor(copiesNum)))
    : 1;

  return { colorMode, sides, copies, paperSize, binding };
}

function toSafeStudentOrderDto(order: StoredOrderRow) {
  return {
    id: order.id,
    referenceId: order.referenceId,
    createdAt: order.createdAt,
    updatedAt: order.updatedAt,
    dropType: order.dropType,
    dropLocation: order.dropLocation,
    slotLabelSnapshot: order.slotLabelSnapshot,
    slotWindowSnapshot: order.slotWindowSnapshot,
    files: order.files.map(({ storageBucket: _b, storagePath: _p, ...rest }) => rest),
    totalPages: order.totalPages,
    totalSheets: order.totalSheets,
    bill: order.bill,
    status: order.status,
    adminNote: order.adminNote,
  };
}

router.get('/health', (_req: Request, res: Response) => {
  res.json({
    ok: true,
    service: 'kopiqo-api',
    persistence: getPersistenceInfo(),
  });
});

router.get('/public/config', async (_req: Request, res: Response, next: NextFunction) => {
  try {
    const [pricingWithQr, slots, orders] = await Promise.all([
      getPricingFromDb(),
      getSlotsFromDb(),
      getAllOrdersFromDb(),
    ]);

    const capacityOrders = orders.map((o) => ({
      slotId: o.slotId,
      status: o.status,
    })) as unknown as Parameters<typeof evaluateSlot>[1];

    const now = new Date();
    const evaluatedSlots = slots.map((slot) =>
      evaluateSlot(slot, capacityOrders, now)
    );

    const { qrInfo, ...publicPricing } = pricingWithQr;

    res.json({
      pricing: publicPricing,
      hasPaymentQr: Boolean(qrInfo.key),
      slots,
      evaluatedSlots,
    });
  } catch (err) {
    next(err);
  }
});

router.get(
  '/public/payment-qr',
  async (_req: Request, res: Response, _next: NextFunction) => {
    try {
      const pricing = await getPricingFromDb();
      if (!pricing.qrInfo.key || !pricing.qrInfo.mime) {
        res.status(404).json({ error: 'Payment QR image not configured yet.' });
        return;
      }

      const bytes = await readPrivateFile('qr', pricing.qrInfo.key);
      res.setHeader('Content-Type', pricing.qrInfo.mime);
      res.setHeader('Cache-Control', 'no-store');
      res.send(bytes);
    } catch {
      res.status(404).json({ error: 'Payment QR file not found.' });
    }
  }
);

router.post(
  '/orders',
  upload.fields([
    { name: 'pdfs', maxCount: MAX_PDF_COUNT },
    { name: 'paymentProof', maxCount: 1 },
  ]),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const uploadedFiles = (req.files || {}) as {
        pdfs?: Express.Multer.File[];
        paymentProof?: Express.Multer.File[];
      };
      const pdfUploads = uploadedFiles.pdfs ?? [];
      const proofUpload = uploadedFiles.paymentProof?.[0];

      if (pdfUploads.length === 0) {
        res.status(400).json({ error: 'Upload at least one PDF file.' });
        return;
      }
      if (!proofUpload) {
        res.status(400).json({ error: 'Upload your UPI payment screenshot.' });
        return;
      }

      let payload: Record<string, unknown>;
      try {
        payload = JSON.parse(String(req.body?.payload || '{}'));
      } catch {
        res.status(400).json({ error: 'Invalid order payload JSON.' });
        return;
      }

      const studentName = String(payload.studentName || '').trim();
      if (studentName.length < 2 || studentName.length > 80) {
        res
          .status(400)
          .json({ error: 'Student name must be between 2 and 80 characters.' });
        return;
      }

      const rawPhone = String(payload.phone || '').replace(/\D/g, '');
      const normalizedPhone =
        rawPhone.length > 10 ? rawPhone.slice(-10) : rawPhone;
      if (!/^\d{10}$/.test(normalizedPhone)) {
        res.status(400).json({
          error: 'Enter a valid 10-digit WhatsApp / mobile phone number.',
        });
        return;
      }

      const dropType: DropType | null =
        payload.dropType === 'PG'
          ? 'PG'
          : payload.dropType === 'Uni'
            ? 'Uni'
            : null;
      if (!dropType) {
        res.status(400).json({ error: 'Drop type must be either PG or Uni.' });
        return;
      }

      const rawDropLocation = String(payload.dropLocation || '').trim();
      if (dropType === 'Uni') {
        if (rawDropLocation !== 'LC1' && rawDropLocation !== 'LC2') {
          res
            .status(400)
            .json({ error: 'Uni deliveries only allow drop point LC1 or LC2.' });
          return;
        }
      } else if (rawDropLocation.length < 3 || rawDropLocation.length > 200) {
        res.status(400).json({
          error: 'Enter your exact PG name, room, and block (3–200 chars).',
        });
        return;
      }

      const deliveryNote = String(payload.deliveryNote || '').trim().slice(0, 250);
      const utrReference = String(payload.utrReference || '')
        .trim()
        .replace(/[^a-zA-Z0-9_-]/g, '')
        .slice(0, 40);

      if (payload.disclaimerAccepted !== true) {
        res.status(400).json({
          error: 'You must accept the payment screenshot authenticity policy.',
        });
        return;
      }

      const slotId = String(payload.slotId || '').trim();
      const [allSlots, currentOrders] = await Promise.all([
        getSlotsFromDb(),
        getAllOrdersFromDb(),
      ]);

      const targetSlot = allSlots.find((s) => s.id === slotId);
      if (!targetSlot) {
        res.status(400).json({ error: 'Selected delivery slot does not exist.' });
        return;
      }

      if (!isSlotCompatibleWithDropType(targetSlot, dropType)) {
        res.status(400).json({
          error: 'Uni deliveries are restricted to Morning slots only.',
        });
        return;
      }

      const capacityOrders = currentOrders.map((o) => ({
        slotId: o.slotId,
        status: o.status,
      })) as unknown as Parameters<typeof evaluateSlot>[1];
      const evaluated = evaluateSlot(targetSlot, capacityOrders, new Date());

      if (!evaluated.isBookable) {
        res.status(409).json({
          error: `Selected slot is unavailable (${evaluated.statusLabel}).`,
        });
        return;
      }

      let validatedProof: ReturnType<typeof validateRasterImageBuffer>;
      try {
        validatedProof = validateRasterImageBuffer(
          proofUpload.buffer,
          proofUpload.originalname
        );
      } catch (err) {
        res.status(400).json({
          error: err instanceof Error ? err.message : 'Invalid payment screenshot.',
        });
        return;
      }

      const specMode: 'per_order' | 'per_file' =
        payload.specMode === 'per_file' ? 'per_file' : 'per_order';
      const orderSpec = sanitizeSpec(payload.orderSpec);
      const rawFileSpecs = Array.isArray(payload.fileSpecs) ? payload.fileSpecs : [];

      const validatedPdfs: Array<{
        fileId: string;
        sanitizedName: string;
        sizeBytes: number;
        pageCount: number;
        buffer: Buffer;
        spec: PrintSpec;
      }> = [];

      for (let i = 0; i < pdfUploads.length; i++) {
        const pdfFile = pdfUploads[i];
        try {
          const parsed = await validatePdfBuffer(
            pdfFile.buffer,
            pdfFile.originalname
          );
          const spec =
            specMode === 'per_file' ? sanitizeSpec(rawFileSpecs[i]) : orderSpec;
          validatedPdfs.push({
            fileId: `pdf-${crypto.randomUUID()}`,
            sanitizedName: parsed.sanitizedName,
            sizeBytes: pdfFile.buffer.length,
            pageCount: parsed.pageCount,
            buffer: pdfFile.buffer,
            spec,
          });
        } catch (err) {
          res.status(400).json({
            error:
              err instanceof Error ? err.message : 'Invalid PDF file uploaded.',
          });
          return;
        }
      }

      const activePricing = await getPricingFromDb();
      const billInputFiles: UploadedPdfFile[] = validatedPdfs.map((p) => ({
        id: p.fileId,
        fileName: p.sanitizedName,
        fileSizeBytes: p.sizeBytes,
        pageCount: p.pageCount,
        status: 'ready',
        spec: p.spec,
      }));
      const serverBill = calculateOrderBill(
        billInputFiles,
        activePricing,
        specMode,
        orderSpec
      );

      const orderId = `ord-${crypto.randomUUID()}`;
      const referenceId = `KPQ-${crypto.randomInt(1000, 9999)}`;
      const nowIso = new Date().toISOString();
      const studentAccessToken = crypto.randomBytes(24).toString('hex');
      const studentAccessTokenHash = hashSha256(studentAccessToken);

      const savedKeys: Array<{ kind: 'pdfs' | 'proofs'; key: string }> = [];
      const fileStorage: StoredFileMeta[] = [];
      const pdfBucket = getPrivateBucketName('pdfs');

      try {
        for (const pdf of validatedPdfs) {
          const storageKey = `${orderId}_${pdf.fileId}.pdf`;
          await savePrivateFile('pdfs', storageKey, pdf.buffer, 'application/pdf');
          savedKeys.push({ kind: 'pdfs', key: storageKey });
          fileStorage.push({
            fileId: pdf.fileId,
            storageKey,
            sanitizedName: pdf.sanitizedName,
            sizeBytes: pdf.sizeBytes,
          });
        }

        const storageById = new Map(fileStorage.map((m) => [m.fileId, m]));
        const linkedFiles = serverBill.items.map((item) => ({
          ...item,
          storageBucket: pdfBucket,
          storagePath: storageById.get(item.id)?.storageKey,
        }));

        const proofKey = `${orderId}_proof.${validatedProof.ext}`;
        await savePrivateFile(
          'proofs',
          proofKey,
          proofUpload.buffer,
          validatedProof.mimeType
        );
        savedKeys.push({ kind: 'proofs', key: proofKey });

        const newOrder: StoredOrderRow = {
          id: orderId,
          referenceId,
          createdAt: nowIso,
          updatedAt: nowIso,
          studentName,
          phone: normalizedPhone,
          dropType,
          dropLocation: rawDropLocation,
          deliveryNote: deliveryNote || undefined,
          slotId: targetSlot.id,
          slotLabelSnapshot: targetSlot.label,
          slotWindowSnapshot: targetSlot.deliveryWindow,
          specMode,
          files: linkedFiles,
          fileStorage,
          totalPages: serverBill.totalSourcePages,
          totalSheets: serverBill.totalSheetsUsed,
          bill: serverBill,
          proofStorageKey: proofKey,
          proofFileName: validatedProof.sanitizedName,
          proofMimeType: validatedProof.mimeType,
          proofSizeBytes: proofUpload.buffer.length,
          proofUtr: utrReference || undefined,
          disclaimerAccepted: true,
          status: 'Pending Verification',
          studentAccessTokenHash,
        };

        await insertOrderInDb(newOrder);

        res.status(201).json({
          order: toSafeStudentOrderDto(newOrder),
          accessToken: studentAccessToken,
        });
      } catch (err) {
        await Promise.all(
          savedKeys.map((k) => deletePrivateFile(k.kind, k.key))
        );
        console.error('Failed to persist print order:', err);
        res.status(500).json({ error: 'Unable to save order on server.' });
      }
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  '/orders/track',
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const items = Array.isArray(req.body?.items)
        ? req.body.items.slice(0, 25)
        : [];
      const results = [];

      for (const item of items) {
        if (
          !item ||
          typeof item.id !== 'string' ||
          typeof item.accessToken !== 'string'
        ) {
          continue;
        }
        const order = await getOrderByIdFromDb(item.id);
        if (!order) continue;

        const candidateHash = Buffer.from(hashSha256(item.accessToken), 'hex');
        const storedHash = Buffer.from(order.studentAccessTokenHash, 'hex');
        if (
          candidateHash.length === storedHash.length &&
          crypto.timingSafeEqual(candidateHash, storedHash)
        ) {
          results.push(toSafeStudentOrderDto(order));
        }
      }

      res.json({ orders: results });
    } catch (err) {
      next(err);
    }
  }
);

export default router;
