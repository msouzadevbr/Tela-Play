// Configuração central: tudo que varia por ambiente é lido aqui, uma única vez.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';
import { DEFAULT_FILE, resolveDatabaseFile } from '../../../database/config.js';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');

const int = (def, min = 0) => z.coerce.number().int().min(min).default(def);
const csv = z.string().default('').transform((s) => s.split(',').map((x) => x.trim()).filter(Boolean));

const schema = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  HOST: z.string().default('127.0.0.1'),
  PORT: int(3333),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
  DATABASE_FILE: z.string().default(DEFAULT_FILE),
  CORS_ORIGINS: csv,
  TRUST_PROXY: int(0),
  TEST_ACCOUNT: z.enum(['true', 'false']).optional(),
  SESSION_DAYS: int(30, 1),
  ADMIN_USERNAME: z.string().trim().toLowerCase().max(254).regex(/^([a-z0-9._-]{3,40}|[^\s@]+@[^\s@]+\.[^\s@]+)$/, 'use de 3 a 40 letras sem acento, números, ponto, hífen ou _, ou um e-mail').optional(),
  ADMIN_PASSWORD: z.string().min(8, 'use pelo menos 8 caracteres').max(200).optional(),
  PLAYBACK_MODE: z.enum(['proxy', 'direct']).default('proxy'),
  CATALOG_SOURCE_URL: z.string().trim().max(4000).optional(),
  CATALOG_STREAM_HOSTS: csv,
  SYNC_INTERVAL_HOURS: z.coerce.number().int().min(0).max(720).nullable().default(null),
  MAX_LIST_MB: int(100, 1),
  MAX_LIST_ITEMS: int(300000, 1),
  LINK_TIMEOUT_MS: int(30000, 100),
  LINK_MAX_REDIRECTS: int(3),
  LINK_ALLOWED_HOSTS: csv,
  LINK_DEV_ALLOW_PRIVATE: csv,
  DEMO_MEDIA_BASE: z.url().optional(),
  REFRESH_MIN_HOURS: int(1, 1),
  REFRESH_COOLDOWN_SECONDS: int(60),
  RATE_LIMIT_PER_MINUTE: int(600, 1),
  RATE_LIMIT_AUTH: int(20, 1),
  RATE_LIMIT_IMPORTS: int(30, 1),
}).refine((e) => !e.ADMIN_USERNAME === !e.ADMIN_PASSWORD, { path: ['ADMIN_USERNAME'], message: 'preencha ADMIN_USERNAME e ADMIN_PASSWORD juntos' });

export function loadConfig(source = process.env) {
  // Uma variável vazia no .env equivale a "não definida".
  const clean = Object.fromEntries(Object.entries(source).filter(([, v]) => v !== ''));
  const parsed = schema.safeParse(clean);
  if (!parsed.success) {
    const lines = parsed.error.issues.map((i) => `  - ${i.path.join('.')}: ${i.message}`).join('\n');
    throw new Error(`Configuração inválida (.env):\n${lines}`);
  }
  const e = parsed.data;
  const production = e.NODE_ENV === 'production';
  const testAccount = e.TEST_ACCOUNT ? e.TEST_ACCOUNT === 'true' : !production;
  const local = ['127.0.0.1', 'localhost', '::1'].includes(e.HOST) && !e.TRUST_PROXY;
  if (e.SYNC_INTERVAL_HOURS && e.SYNC_INTERVAL_HOURS < e.REFRESH_MIN_HOURS) throw new Error(`Configuração inválida (.env):\n  - SYNC_INTERVAL_HOURS: use 0 (só manual) ou pelo menos ${e.REFRESH_MIN_HOURS} (REFRESH_MIN_HOURS)`);
  return {
    env: e.NODE_ENV,
    production,
    host: e.HOST,
    port: e.PORT,
    logLevel: e.LOG_LEVEL,
    databaseFile: resolveDatabaseFile(e.DATABASE_FILE),
    corsOrigins: e.CORS_ORIGINS,
    trustProxy: e.TRUST_PROXY,
    testAccount,
    admin: e.ADMIN_USERNAME ? { login: e.ADMIN_USERNAME, password: e.ADMIN_PASSWORD } : null,
    // A senha é pública: só vale no próprio computador, e nunca junto de um administrador de verdade.
    testAdmin: testAccount && local && !e.ADMIN_USERNAME,
    playbackMode: e.PLAYBACK_MODE,
    sessionMs: e.SESSION_DAYS * 86400000,
    // A fonte única. Definida aqui, tem prioridade sobre o painel. O intervalo nulo deixa a escolha com o painel.
    source: { url: e.CATALOG_SOURCE_URL ?? null, intervalHours: e.SYNC_INTERVAL_HOURS },
    // Só entram no catálogo os títulos transmitidos destes domínios. Vazio: todos.
    streamHosts: e.CATALOG_STREAM_HOSTS.map((h) => h.toLowerCase()),
    maxListItems: e.MAX_LIST_ITEMS,
    link: {
      timeoutMs: e.LINK_TIMEOUT_MS,
      maxRedirects: e.LINK_MAX_REDIRECTS,
      maxBytes: e.MAX_LIST_MB * 1024 * 1024,
      allowedHosts: e.LINK_ALLOWED_HOSTS.map((h) => h.toLowerCase()),
      // Exceção usada pelos testes locais (host:porta). Nunca vale em produção.
      devAllowPrivate: production ? [] : e.LINK_DEV_ALLOW_PRIVATE,
    },
    refresh: { minHours: e.REFRESH_MIN_HOURS, cooldownMs: e.REFRESH_COOLDOWN_SECONDS * 1000 },
    rateLimit: { perMinute: e.RATE_LIMIT_PER_MINUTE, auth: e.RATE_LIMIT_AUTH, imports: e.RATE_LIMIT_IMPORTS },
    demoMediaBase: e.DEMO_MEDIA_BASE,
    distDir: path.join(ROOT, 'frontend/dist'),
  };
}
