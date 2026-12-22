// Processamento central, compartilhado pelas duas entradas (lista enviada e link):
// interpreta -> padroniza -> valida -> remove duplicados -> grava em lotes -> retira o que saiu da fonte.
import { PARSERS, detectFormat } from './parsers/index.js';
import { normalize } from './normalizer.js';
import { sectionOf } from './sections.js';
import { AppError, unprocessable } from '../utils/errors.js';
import { breathe, nowIso } from '../utils/text.js';

const PARSE_CHUNK = 2000;
const SAVE_CHUNK = 250;
const MAX_ISSUES = 50;

export async function readRecords(text, { maxItems, onProgress = () => {} }) {
  const format = detectFormat(text);
  const seen = new Set();
  const out = { format, total: 0, duplicated: 0, rejected: 0, records: [], issues: [] };
  const issue = (line, title, reason) => { if (out.issues.length < MAX_ISSUES) out.issues.push({ line, title: String(title ?? '').slice(0, 120), reason }); };
  for (const raw of PARSERS[format](text)) {
    out.total++;
    if (out.total > maxItems) throw new AppError(413, 'LISTA_GRANDE_DEMAIS', `A lista passa do limite de ${maxItems.toLocaleString('pt-BR')} registros.`);
    const { record, invalid } = normalize(raw);
    if (invalid) { out.rejected++; issue(raw.line, raw.title, invalid); }
    else if (seen.has(record.urlKey)) { out.duplicated++; issue(raw.line, record.title, 'Duplicado: mesmo endereço de outro registro'); }
    else { seen.add(record.urlKey); out.records.push(record); }
    if (out.total % PARSE_CHUNK === 0) { onProgress(raw.offset / text.length); await breathe(); }
  }
  if (!out.total) throw unprocessable('LISTA_VAZIA', 'Nenhum registro foi encontrado na lista.');
  if (!out.records.length) throw unprocessable('SEM_REGISTROS_VALIDOS', `Nenhum dos ${out.total} registros da lista é válido.`, { issues: out.issues, total: out.total, rejected: out.rejected });
  return out;
}

export async function storeRecords(contents, { ownerId, listId, runId, records, onProgress = () => {} }) {
  const now = nowIso();
  let added = 0;
  for (let i = 0; i < records.length; i += SAVE_CHUNK) {
    added += contents.saveBatch(ownerId, listId, runId, records.slice(i, i + SAVE_CHUNK), { firstPosition: i, sectionOf, now });
    onProgress(Math.min(1, (i + SAVE_CHUNK) / records.length));
    await breathe();
  }
  // Só depois de gravar tudo é que os itens antigos saem: uma falha no meio nunca esvazia a lista.
  let removed = 0, n;
  while ((n = contents.pruneBatch(listId, runId, 1000))) { removed += n; await breathe(); }
  await cleanup(contents, ownerId);
  return { added, removed, stored: contents.countInList(listId) };
}

export async function cleanup(contents, ownerId) {
  while (contents.deleteOrphansBatch(ownerId, 1000)) await breathe();
  contents.deleteEmptyCategories(ownerId);
}
