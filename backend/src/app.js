import fs from 'node:fs';
import path from 'node:path';
import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import { errorHandler, requestLog } from './middlewares/index.js';
import { apiRouter } from './routes/index.js';

export function createApp({ config, log, db, services }) {
  const app = express();
  const external = config.playbackMode === 'direct' ? ['http:', 'https:'] : [];
  app.disable('x-powered-by');
  app.set('trust proxy', config.trustProxy);
  app.use(helmet({
    contentSecurityPolicy: {
      useDefaults: false,
      directives: {
        defaultSrc: ["'self'"], baseUri: ["'self'"], objectSrc: ["'none'"], frameAncestors: ["'none'"], formAction: ["'self'"],
        scriptSrc: ["'self'"], workerSrc: ["'self'", 'blob:'],
        styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'], fontSrc: ["'self'", 'https://fonts.gstatic.com'],
        // Capas públicas vêm direto do site delas. O vídeo só sai de outro endereço com PLAYBACK_MODE=direct.
        imgSrc: ["'self'", 'data:', 'http:', 'https:'], mediaSrc: ["'self'", 'blob:', ...external], connectSrc: ["'self'", ...external],
      },
    },
    strictTransportSecurity: false, // definido pelo proxy HTTPS, quando houver
    crossOriginEmbedderPolicy: false,
    crossOriginOpenerPolicy: false,
    originAgentCluster: false,
    referrerPolicy: { policy: 'no-referrer' },
  }));

  const health = () => {
    let database = 'ok';
    try { db.prepare('SELECT 1').get(); } catch { database = 'erro'; }
    return { status: database === 'ok' ? 'ok' : 'erro', database, uptimeSeconds: Math.round(process.uptime()), time: new Date().toISOString() };
  };
  app.use('/api', requestLog(log), cors({ origin: config.corsOrigins.length ? config.corsOrigins : false, credentials: true }), apiRouter({ services, config, health }), errorHandler(log));

  // Em produção, o mesmo servidor entrega o frontend compilado (npm run build).
  if (fs.existsSync(path.join(config.distDir, 'index.html'))) {
    app.use('/assets', express.static(path.join(config.distDir, 'assets'), { immutable: true, maxAge: '1y' }));
    app.use(express.static(config.distDir));
  }
  app.use((req, res) => res.status(404).type('text').send('Não encontrado'));
  app.use(errorHandler(log));
  return app;
}
