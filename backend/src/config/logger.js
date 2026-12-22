import pino from 'pino';

// Logs em JSON, uma linha por evento. Credenciais nunca são registradas.
export const createLogger = (level) => pino({
  level,
  base: undefined,
  timestamp: pino.stdTimeFunctions.isoTime,
  redact: { paths: ['password', '*.password', 'cookie', '*.cookie', 'authorization', '*.authorization'], censor: '[oculto]' },
});
