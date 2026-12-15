import fs from 'node:fs';
import path from 'node:path';
import express, { type NextFunction, type Request, type Response } from 'express';
import multer from 'multer';
import { SERVER_CONFIG } from './config.js';
import adminRoutes from './routes/adminRoutes.js';
import publicRoutes from './routes/publicRoutes.js';
import { securityHeadersMiddleware } from './security.js';

export function createApiApp(): express.Express {
  const app = express();

  app.disable('x-powered-by');
  if (SERVER_CONFIG.isServerless || process.env.TRUST_PROXY === 'true') {
    app.set('trust proxy', 1);
  }

  app.use(securityHeadersMiddleware);
  app.use(express.json({ limit: '512kb' }));

  // Mount API routes
  app.use('/api', publicRoutes);
  app.use('/api/admin', adminRoutes);

  // Catch unmatched /api/* with JSON 404
  app.use('/api', (_req: Request, res: Response) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  // Global error handler including Multer upload limits
  app.use(
    (err: unknown, _req: Request, res: Response, _next: NextFunction): void => {
      if (err instanceof multer.MulterError) {
        if (err.code === 'LIMIT_FILE_SIZE') {
          res
            .status(413)
            .json({ error: 'Uploaded file exceeds maximum allowed size.' });
          return;
        }
        res.status(400).json({ error: err.message });
        return;
      }
      console.error('Unhandled server error:', err);
      res.status(500).json({ error: 'Internal server error.' });
    }
  );

  // Serve built static SPA in standalone Node mode (Vercel serves dist/ via CDN)
  const distDir = path.resolve(process.cwd(), 'dist');
  if (!SERVER_CONFIG.isServerless && fs.existsSync(distDir)) {
    app.use(
      express.static(distDir, {
        index: false,
        setHeaders: (res, filePath) => {
          if (filePath.endsWith('sw.js')) {
            res.setHeader('Cache-Control', 'no-cache');
          }
        },
      })
    );

    app.get('/{*splat}', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  return app;
}
