import crypto from 'node:crypto';
import express, { type NextFunction, type Request, type Response } from 'express';
import multer from 'multer';
import type {
  DeliverySlot,
  OrderStatus,
  PricingConfig,
} from '../../src/types/kopiqo.js';
import { SERVER_CONFIG, isAdminAuthConfigured } from '../config.js';
import {
  DEFAULT_SERVER_PRICING,
  clearAllOrdersInDb,
  deletePrivateFile,
  deleteSlotInDb,
  getAllOrdersFromDb,
  getOrderByIdFromDb,
  getPersistenceInfo,
  getPricingFromDb,
  getSlotsFromDb,
  readPrivateFile,
  resetSlotsInDb,
  savePricingInDb,
  savePrivateFile,
  toAdminOrderDto,
  updateOrderStatusInDb,
  upsertSlotInDb,
} from '../db.js';
import { MAX_IMAGE_BYTES, validateRasterImageBuffer } from '../fileSecurity.js';
import {
  authenticateAdminCredentials,
  checkLoginRateLimit,
  clearLoginRateLimit,
  createAdminSession,
  destroyAdminSession,
  formatSessionCookie,
  getClientIp,
  getCookieToken,
  recordFailedLoginAttempt,
  requireAdminAuth,
} from '../security.js';

const router = express.Router();

const qrUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_IMAGE_BYTES, files: 1 },
});

const VALID_STATUSES = new Set<OrderStatus>([
  'Pending Verification',
  'Verified & Printing',
  'Out for Delivery',
  'Delivered',
  'Rejected - Fake/Invalid Proof',
]);

router.post(
  '/login',
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      if (!isAdminAuthConfigured()) {
        res.status(503).json({
          error:
            'Admin credentials are not configured in server environment variables.',
        });
        return;
      }

      const username = String(req.body?.username || '').trim();
      const password = String(req.body?.password || '');
      const ip = getClientIp(req);

      const rateStatus = await checkLoginRateLimit(ip, username);
      if (!rateStatus.allowed) {
        res.setHeader('Retry-After', String(rateStatus.retryAfterSeconds));
        res.status(429).json({
          error: `Too many failed login attempts. Try again in ${Math.ceil(
            rateStatus.retryAfterSeconds / 60
          )} minute(s).`,
        });
        return;
      }

      if (
        !username ||
        !password ||
        !authenticateAdminCredentials(username, password)
      ) {
        await recordFailedLoginAttempt(ip, username);
        res.status(401).json({ error: 'Invalid admin credentials.' });
        return;
      }

      await clearLoginRateLimit(ip, username);
      const rawToken = await createAdminSession(
        username,
        String(req.headers['user-agent'] || '')
      );
      const maxAgeSeconds = Math.floor(SERVER_CONFIG.sessionTtlMs / 1000);
      res.setHeader(
        'Set-Cookie',
        formatSessionCookie(rawToken, req, maxAgeSeconds)
      );
      res.json({
        authenticated: true,
        username,
        role: 'admin',
      });
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  '/logout',
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const token = getCookieToken(req);
      await destroyAdminSession(token);
      res.setHeader('Set-Cookie', formatSessionCookie('', req, 0));
      res.json({ authenticated: false });
    } catch (err) {
      next(err);
    }
  }
);

// All endpoints below require a valid authenticated Admin session (401/403 otherwise)
router.use(requireAdminAuth);

router.get('/session', (req: Request, res: Response) => {
  res.json({
    authenticated: true,
    username: req.admin!.username,
    role: req.admin!.role,
    persistence: getPersistenceInfo(),
  });
});

router.get('/orders', async (_req: Request, res: Response, next: NextFunction) => {
  try {
    const orders = (await getAllOrdersFromDb()).map(toAdminOrderDto);
    res.json({ orders });
  } catch (err) {
    next(err);
  }
});

router.patch(
  '/orders/:orderId/status',
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const orderId = String(req.params.orderId || '');
      const status = req.body?.status as OrderStatus;
      if (!VALID_STATUSES.has(status)) {
        res.status(400).json({ error: 'Invalid order status value.' });
        return;
      }

      const adminNote =
        req.body?.adminNote !== undefined
          ? String(req.body.adminNote).trim().slice(0, 400)
          : undefined;

      const updated = await updateOrderStatusInDb(orderId, status, adminNote);
      if (!updated) {
        res.status(404).json({ error: 'Order not found.' });
        return;
      }

      res.json({ order: toAdminOrderDto(updated) });
    } catch (err) {
      next(err);
    }
  }
);

router.delete(
  '/orders',
  async (_req: Request, res: Response, next: NextFunction) => {
    try {
      await clearAllOrdersInDb();
      res.json({ orders: [] });
    } catch (err) {
      next(err);
    }
  }
);

router.get('/orders/:orderId/proof', async (req: Request, res: Response) => {
  const order = await getOrderByIdFromDb(String(req.params.orderId || ''));
  if (!order) {
    res.status(404).json({ error: 'Order not found.' });
    return;
  }

  try {
    const bytes = await readPrivateFile('proofs', order.proofStorageKey);
    res.setHeader('Content-Type', order.proofMimeType);
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Content-Security-Policy', 'sandbox');
    res.send(bytes);
  } catch {
    res.status(404).json({ error: 'Payment proof file missing.' });
  }
});

router.get(
  '/orders/:orderId/pdfs/:fileId',
  async (req: Request, res: Response) => {
    const order = await getOrderByIdFromDb(String(req.params.orderId || ''));
    if (!order) {
      res.status(404).json({ error: 'Order not found.' });
      return;
    }

    const fileId = String(req.params.fileId || '');
    const meta = order.fileStorage.find((f) => f.fileId === fileId);
    if (!meta) {
      res.status(404).json({ error: 'PDF file not found on order.' });
      return;
    }

    try {
      const bytes = await readPrivateFile('pdfs', meta.storageKey);
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="${meta.sanitizedName}"`
      );
      res.setHeader('Cache-Control', 'no-store');
      res.send(bytes);
    } catch {
      res.status(404).json({ error: 'PDF file missing on server.' });
    }
  }
);

function parseBoundedNumber(
  value: unknown,
  min: number,
  max: number
): number | null {
  const n = Number(value);
  if (!Number.isFinite(n) || n < min || n > max) return null;
  return Math.round(n * 100) / 100;
}

router.put('/pricing', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const body = (req.body || {}) as Record<string, unknown>;
    const bwSingleRate = parseBoundedNumber(body.bwSingleRate, 0, 500);
    const bwDuplexRate = parseBoundedNumber(body.bwDuplexRate, 0, 500);
    const colorSingleRate = parseBoundedNumber(body.colorSingleRate, 0, 1000);
    const colorDuplexRate = parseBoundedNumber(body.colorDuplexRate, 0, 1000);
    const a3Multiplier = parseBoundedNumber(body.a3Multiplier, 1, 20);
    const deliveryFee = parseBoundedNumber(body.deliveryFee, 0, 500);
    const freeDeliveryThreshold = parseBoundedNumber(
      body.freeDeliveryThreshold,
      0,
      10000
    );

    const bindingRaw = (body.bindingPrices || {}) as Record<string, unknown>;
    const staple = parseBoundedNumber(bindingRaw.staple ?? 0, 0, 500);
    const spiral = parseBoundedNumber(bindingRaw.spiral ?? 0, 0, 1000);
    const folder = parseBoundedNumber(bindingRaw.folder ?? 0, 0, 1000);

    if (
      bwSingleRate === null ||
      bwDuplexRate === null ||
      colorSingleRate === null ||
      colorDuplexRate === null ||
      a3Multiplier === null ||
      deliveryFee === null ||
      freeDeliveryThreshold === null ||
      staple === null ||
      spiral === null ||
      folder === null
    ) {
      res
        .status(400)
        .json({ error: 'Invalid numeric pricing configuration value.' });
      return;
    }

    const nextCfg: PricingConfig = {
      id: 'default-campus-pricing',
      bwSingleRate,
      bwDuplexRate,
      colorSingleRate,
      colorDuplexRate,
      duplexBillingMode:
        body.duplexBillingMode === 'per_page' ? 'per_page' : 'per_sheet',
      a3Multiplier,
      bindingPrices: {
        none: 0,
        staple,
        spiral,
        folder,
      },
      bindingBillingMode:
        body.bindingBillingMode === 'per_order' ? 'per_order' : 'per_copy',
      deliveryFee,
      freeDeliveryThreshold,
      upiId: String(body.upiId || '').trim().slice(0, 100),
      upiPayeeName: String(body.upiPayeeName || '').trim().slice(0, 100),
      paymentQrNote: String(body.paymentQrNote || '').trim().slice(0, 240),
      updatedAt: new Date().toISOString(),
    };

    await savePricingInDb(nextCfg);
    const { qrInfo: _qr, ...savedPublic } = await getPricingFromDb();
    res.json({ pricing: savedPublic });
  } catch (err) {
    next(err);
  }
});

router.post(
  '/pricing/reset',
  async (_req: Request, res: Response, next: NextFunction) => {
    try {
      await savePricingInDb(DEFAULT_SERVER_PRICING);
      const { qrInfo: _qr, ...savedPublic } = await getPricingFromDb();
      res.json({ pricing: savedPublic });
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  '/payment-qr',
  qrUpload.single('qrImage'),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const file = req.file;
      if (!file) {
        res.status(400).json({ error: 'Upload a PNG, JPG, or WEBP QR image.' });
        return;
      }

      let validated: ReturnType<typeof validateRasterImageBuffer>;
      try {
        validated = validateRasterImageBuffer(file.buffer, file.originalname);
      } catch (err) {
        res.status(400).json({
          error: err instanceof Error ? err.message : 'Invalid QR image file.',
        });
        return;
      }

      const current = await getPricingFromDb();
      const oldKey = current.qrInfo.key;
      const newKey = `payment-qr-${crypto.randomUUID()}.${validated.ext}`;

      await savePrivateFile('qr', newKey, file.buffer, validated.mimeType);
      await savePricingInDb(current, {
        key: newKey,
        mime: validated.mimeType,
        fileName: validated.sanitizedName,
      });

      if (oldKey) {
        await deletePrivateFile('qr', oldKey);
      }

      const { qrInfo: _qr, ...savedPublic } = await getPricingFromDb();
      res.json({ pricing: savedPublic });
    } catch (err) {
      next(err);
    }
  }
);

router.delete(
  '/payment-qr',
  async (_req: Request, res: Response, next: NextFunction) => {
    try {
      const current = await getPricingFromDb();
      const oldKey = current.qrInfo.key;
      await savePricingInDb(current, null);

      if (oldKey) {
        await deletePrivateFile('qr', oldKey);
      }

      const { qrInfo: _qr, ...savedPublic } = await getPricingFromDb();
      res.json({ pricing: savedPublic });
    } catch (err) {
      next(err);
    }
  }
);

function validateSlotInput(raw: unknown): DeliverySlot | null {
  const input = (raw || {}) as Record<string, unknown>;
  const id = String(input.id || `slot-${crypto.randomUUID()}`)
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '')
    .slice(0, 60);
  const label = String(input.label || '').trim().slice(0, 80);
  const subtitle = String(input.subtitle || '').trim().slice(0, 160);
  const deliveryWindow = String(input.deliveryWindow || '').trim().slice(0, 80);
  const cutoffTime = String(input.cutoffTime || '').trim();
  const maxOrders = Number(input.maxOrders);
  const sortOrder = Number(input.sortOrder ?? 1);

  if (
    !id ||
    !label ||
    !deliveryWindow ||
    !/^([01]?\d|2[0-3]):[0-5]\d$/.test(cutoffTime) ||
    !Number.isFinite(maxOrders) ||
    maxOrders < 1 ||
    maxOrders > 1000
  ) {
    return null;
  }

  return {
    id,
    label,
    subtitle,
    deliveryWindow,
    cutoffTime,
    slotPeriod: input.slotPeriod === 'evening' ? 'evening' : 'morning',
    maxOrders: Math.floor(maxOrders),
    enabled: Boolean(input.enabled),
    forceOpen: Boolean(input.forceOpen),
    sortOrder: Number.isFinite(sortOrder) ? Math.floor(sortOrder) : 1,
  };
}

router.post('/slots', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const slot = validateSlotInput(req.body);
    if (!slot) {
      res.status(400).json({ error: 'Invalid delivery slot payload.' });
      return;
    }
    await upsertSlotInDb(slot);
    res.json({ slots: await getSlotsFromDb() });
  } catch (err) {
    next(err);
  }
});

router.put(
  '/slots/:slotId',
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const slot = validateSlotInput({
        ...(req.body || {}),
        id: req.params.slotId,
      });
      if (!slot) {
        res.status(400).json({ error: 'Invalid delivery slot payload.' });
        return;
      }
      await upsertSlotInDb(slot);
      res.json({ slots: await getSlotsFromDb() });
    } catch (err) {
      next(err);
    }
  }
);

router.delete(
  '/slots/:slotId',
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const current = await getSlotsFromDb();
      if (current.length <= 1) {
        res
          .status(400)
          .json({ error: 'At least one delivery slot must remain configured.' });
        return;
      }
      const deleted = await deleteSlotInDb(String(req.params.slotId || ''));
      if (!deleted) {
        res.status(404).json({ error: 'Slot not found.' });
        return;
      }
      res.json({ slots: await getSlotsFromDb() });
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  '/slots/reset',
  async (_req: Request, res: Response, next: NextFunction) => {
    try {
      const slots = await resetSlotsInDb();
      res.json({ slots });
    } catch (err) {
      next(err);
    }
  }
);

export default router;
