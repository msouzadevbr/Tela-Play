import crypto from 'node:crypto';
import { parseCookie } from 'cookie';
import { rateLimit } from 'express-rate-limit';
import { AppError, badRequest, forbidden, notFound } from '../utils/errors.js';

export const COOKIE = 'telaplay_session';

export const requestLog = (log) => (req, res, next) => {
  const start = process.hrtime.bigint();
  req.id = crypto.randomUUID();
  res.setHeader('X-Request-Id', req.id);
  res.on('finish', () => {
    // Trechos de vídeo e capas são muitos: só aparecem no log em caso de erro.
    const level = res.statusCode >= 500 ? 'error' : res.statusCode >= 400 ? 'warn' : req.originalUrl.startsWith('/api/media/') ? 'debug' : 'info';
    // Só o caminho: a query pode ter termos de busca pessoais.
    log[level]({ event: 'http', reqId: req.id, method: req.method, path: req.originalUrl.split('?')[0].slice(0, 120), status: res.statusCode, ms: Number((process.hrtime.bigint() - start) / 1000000n), code: res.locals.errorCode }, 'requisição');
  });
  next();
};

// Defesa contra CSRF, somada ao cookie SameSite: escrita só a partir do próprio site ou de origens liberadas.
export const sameOrigin = (config) => (req, res, next) => {
  const { origin } = req.headers;
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method) || !origin) return next();
  let host = null;
  try { host = new URL(origin).host; } catch { /* origem opaca */ }
  if (host === req.headers.host || config.corsOrigins.includes(origin)) return next();
  next(forbidden('ORIGEM_NAO_PERMITIDA', 'Origem não permitida.'));
};

export const requireAuth = (account) => (req, res, next) => {
  const { sessionId, user } = account.authenticate(parseCookie(req.headers.cookie || '')[COOKIE]);
  req.user = user;
  req.sessionId = sessionId;
  next();
};

export const requireAdmin = (req, res, next) => next(req.user.role === 'admin' ? undefined : forbidden('ACESSO_RESTRITO', 'Esta área é exclusiva do administrador.'));

// Perfil ativo (cabeçalho X-Profile-Id): define classificação permitida e destino das notificações.
export const withProfile = (account) => (req, res, next) => {
  const id = req.headers['x-profile-id'];
  req.profile = id ? account.profile(req.user.id, String(id)) : null;
  next();
};
export const ownProfile = (account) => (req, res, next) => { req.profile = account.profile(req.user.id, req.params.profileId); next(); };

export const validate = (schemas) => (req, res, next) => {
  req.valid = {};
  for (const [part, schema] of Object.entries(schemas)) {
    const r = schema.safeParse(part === 'body' ? req.body ?? {} : req[part]);
    if (!r.success) {
      const details = r.error.issues.map((i) => ({ field: i.path.join('.'), message: i.message }));
      throw badRequest('DADOS_INVALIDOS', details[0].message, details);
    }
    req.valid[part] = r.data;
  }
  next();
};

export const limiter = (windowMs, limit, message, opts = {}) => rateLimit({
  windowMs, limit, standardHeaders: 'draft-7', legacyHeaders: false, ...opts,
  handler: (req, res, next) => next(new AppError(429, 'MUITAS_REQUISICOES', message)),
});

export const apiNotFound = (req, res, next) => next(notFound('Endpoint não encontrado.'));

// Tratamento central: todo erro da API sai daqui, no mesmo formato e sem detalhes internos.
export const errorHandler = (log) => (err, req, res, next) => {
  if (res.headersSent) return next(err);
  let e = err;
  if (!(e instanceof AppError)) {
    if (err.type === 'entity.too.large') e = new AppError(413, 'CONTEUDO_GRANDE_DEMAIS', 'O arquivo enviado passa do tamanho máximo permitido.');
    else if (err.type === 'entity.parse.failed') e = badRequest('JSON_INVALIDO', 'O corpo da requisição não é um JSON válido.');
    else if (err.status >= 400 && err.status < 500) e = new AppError(err.status, 'REQUISICAO_INVALIDA', 'Requisição inválida.');
    else {
      log.error({ event: 'error', reqId: req.id, err }, 'erro não tratado');
      e = new AppError(500, 'ERRO_INTERNO', 'Ocorreu um erro inesperado. Tente novamente em instantes.');
    }
  }
  res.locals.errorCode = e.code;
  res.status(e.status).json({ success: false, message: e.message, error: { code: e.code, ...(e.details ? { details: e.details } : {}), requestId: req.id } });
};
