// Processamento central, compartilhado pelas duas entradas (link e arquivo):
// interpreta -> padroniza -> valida -> remove duplicados -> agrupa séries -> grava em lotes só o que mudou -> retira o que saiu da fonte.
import { PARSERS, detectFormat } from './parsers/index.js';
import { normalize } from './normalizer.js';
import { sectionOf } from './sections.js';
import { AppError, unprocessable } from '../utils/errors.js';
import { breathe, norm, nowIso } from '../utils/text.js';
import { stableKey } from '../utils/url.js';
import { RATING_ORDER } from '../utils/ratings.js';

const PARSE_CHUNK = 2000;
const SAVE_CHUNK = 250;
const MAX_ISSUES = 50;

export async function readRecords(text, { maxItems, streamHosts = [], secrets = [], listId, onProgress = () => {} }) {
  const format = detectFormat(text);
  const seen = new Set();
  const out = { format, total: 0, duplicated: 0, rejected: 0, filtered: 0, records: [], issues: [], byType: {} };
  const allowed = (url) => { const h = new URL(url).hostname; return streamHosts.some((a) => h === a || h.endsWith('.' + a)); };
  const issue = (line, title, reason) => { if (out.issues.length < MAX_ISSUES) out.issues.push({ line, title: String(title ?? '').slice(0, 120), reason }); };
  for (const raw of PARSERS[format](text)) {
    out.total++;
    if (out.total > maxItems) throw new AppError(413, 'LISTA_GRANDE_DEMAIS', `A lista passa do limite de ${maxItems.toLocaleString('pt-BR')} registros.`);
    const { record, invalid } = normalize(raw);
    if (record && secrets.length) {
      const key = stableKey(record.urlKey, secrets, listId);
      if (key !== record.urlKey) Object.assign(record, { oldKey: record.urlKey, urlKey: key });
    }
    if (invalid) { out.rejected++; issue(raw.line, raw.title, invalid); }
    else if (streamHosts.length && !allowed(record.url)) out.filtered++;
    else if (seen.has(record.urlKey)) { out.duplicated++; issue(raw.line, record.title, 'Duplicado: mesmo endereço de outro registro'); }
    else { seen.add(record.urlKey); out.records.push(record); out.byType[record.type] = (out.byType[record.type] || 0) + 1; }
    if (out.total % PARSE_CHUNK === 0) { onProgress(raw.offset / text.length); await breathe(); }
  }
  if (!out.total) throw unprocessable('LISTA_VAZIA', 'Nenhum registro foi encontrado na lista.');
  if (!out.records.length && out.filtered) throw unprocessable('NENHUM_PERMITIDO', 'Nenhum título da lista é transmitido dos domínios de CATALOG_STREAM_HOSTS, no .env do servidor.', { issues: out.issues, total: out.total, rejected: out.rejected });
  if (!out.records.length) throw unprocessable('SEM_REGISTROS_VALIDOS', `Nenhum dos ${out.total} registros da lista é válido.`, { issues: out.issues, total: out.total, rejected: out.rejected });
  out.items = out.records.length;
  out.records = await groupSeries(out.records);
  return out;
}

// Cria o registro de cada série logo antes do primeiro episódio dela, só com o que os episódios informam.
export async function groupSeries(records) {
  const series = new Map(), out = [];
  for (let i = 0; i < records.length; i++) {
    const r = records[i];
    if (r.type === 'serie') {
      const key = 'series:' + norm(r.seriesTitle).replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
      let s = series.get(key);
      if (!s) {
        s = {
          kind: 'series', urlKey: key, url: '', title: r.seriesTitle, type: 'serie', image: null, year: r.year, duration: null, rating: r.rating, synopsis: r.synopsis,
          externalId: null, seriesTitle: null, season: null, episode: null, categories: [], metadata: { cast: [], director: [], audio: [], quality: [] },
        };
        series.set(key, s);
        out.push(s);
      }
      s.image ??= r.image;
      // Só vira dado da série o que é igual em todos os episódios.
      if (s.year !== r.year) s.year = null;
      if (s.synopsis !== r.synopsis) s.synopsis = null;
      // A série segue o episódio de classificação mais alta. Se falta em algum, fica sem classificação (e oculta em perfis restritos).
      s.rating = s.rating && r.rating ? RATING_ORDER[Math.max(RATING_ORDER.indexOf(s.rating), RATING_ORDER.indexOf(r.rating))] : null;
      for (const c of r.categories) if (s.categories.length < 10 && !s.categories.some((x) => x.slug === c.slug)) s.categories.push(c);
      for (const k of Object.keys(s.metadata)) for (const v of r.metadata[k]) if (s.metadata[k].length < 30 && !s.metadata[k].includes(v)) s.metadata[k].push(v);
      Object.assign(r, { kind: 'episode', parentKey: key });
    }
    out.push(r);
    if (i % PARSE_CHUNK === 0) await breathe();
  }
  return out;
}

export async function storeRecords(contents, { ownerId, listId, runId, records, onProgress = () => {} }) {
  const now = nowIso();
  const parents = new Map(); // séries já gravadas nesta importação
  let added = 0, updated = 0;
  for (let i = 0; i < records.length; i += SAVE_CHUNK) {
    const r = contents.saveBatch(ownerId, listId, runId, records.slice(i, i + SAVE_CHUNK), { firstPosition: i, sectionOf, now, parents });
    added += r.added; updated += r.updated;
    onProgress(Math.min(1, (i + SAVE_CHUNK) / records.length));
    await breathe();
  }
  // Só depois de gravar tudo é que os itens antigos saem: uma falha no meio nunca esvazia a lista.
  const removed = contents.countStale(listId, runId);
  while (contents.pruneBatch(listId, runId, 1000)) await breathe();
  await cleanup(contents, ownerId);
  return { added, updated, removed, stored: contents.countInList(listId) };
}

export async function cleanup(contents, ownerId) {
  while (contents.deleteOrphansBatch(ownerId, 1000)) await breathe();
  contents.deleteEmptyCategories(ownerId);
}
