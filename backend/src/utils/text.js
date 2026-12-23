import { createHash, randomUUID } from 'node:crypto';

export const uid = () => randomUUID();
export const sha256 = (v) => createHash('sha256').update(v).digest('hex');
export const nowIso = () => new Date().toISOString();

// Remove caracteres de controle e espaços repetidos. O React escapa HTML na exibição.
export const clean = (v, max = 300) => {
  if (v === null || v === undefined || typeof v === 'object') return '';
  // eslint-disable-next-line no-control-regex
  return String(v).replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\ufeff]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max).trim();
};

export const norm = (s) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
export const slugify = (s) => norm(s).replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-+|-+$/g, '').slice(0, 80);
export const likeTerm = (s) => `%${norm(s).trim().replace(/[\\%_]/g, '\\$&')}%`;

// Devolve o controle ao servidor entre lotes, para não travar outras requisições.
export const breathe = () => new Promise((r) => setImmediate(r));
