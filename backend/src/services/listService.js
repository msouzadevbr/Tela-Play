// Cadastro e gerenciamento de listas, fila de processamento e atualização periódica.
import { AppError, conflict, notFound, tooMany } from '../utils/errors.js';
import { clean, nowIso, sha256, uid } from '../utils/text.js';
import { decodeText, detectFormat } from './parsers/index.js';
import { cleanup, readRecords, storeRecords } from './importPipeline.js';

const CONCURRENCY = 2;
const MAX_PENDING_PER_USER = 5;
const HISTORY_PER_LIST = 50;

export function listService({ lists, contents, library, accounts, fetcher, config, log }) {
  const queue = [];
  let running = 0, stopped = false;
  const idleWaiters = [];

  const get = (userId, id) => lists.find(id, userId) || (() => { throw notFound('Lista não encontrada.'); })();
  const nextRefresh = (hours) => (hours ? new Date(Date.now() + hours * 3600000).toISOString() : null);
  const checkInterval = (hours) => {
    if (hours && hours < config.refresh.minHours) throw new AppError(400, 'INTERVALO_INVALIDO', `O intervalo mínimo de atualização é de ${config.refresh.minHours} horas.`);
    return hours;
  };

  function enqueue({ userId, listId, trigger, text, profileId, before }) {
    if (lists.pendingRuns(userId) >= MAX_PENDING_PER_USER) throw tooMany('MUITOS_PROCESSAMENTOS', 'Há listas demais em processamento. Aguarde a conclusão.');
    const runId = uid();
    lists.transaction(() => {
      before?.();
      lists.insertRun({ id: runId, listId, userId, trigger, now: nowIso() });
      lists.update(listId, { status: 'processing' });
    });
    queue.push({ userId, listId, runId, text, profileId });
    setImmediate(pump);
    return lists.findRun(runId, userId);
  }

  function pump() {
    while (!stopped && running < CONCURRENCY && queue.length) {
      const job = queue.shift();
      running++;
      run(job).finally(() => { running--; pump(); if (!running && (stopped || !queue.length)) idleWaiters.splice(0).forEach((f) => f()); });
    }
  }

  async function run({ userId, listId, runId, text, profileId }) {
    const list = lists.findRow(listId);
    const started = Date.now();
    let last = 0;
    const progress = (phase, from, to) => (f) => {
      if (Date.now() - last < 150) return;
      last = Date.now();
      lists.updateRun(runId, { phase, progress: Math.round(from + (to - from) * f) });
    };
    try {
      lists.updateRun(runId, { status: 'running', phase: list.origin === 'link' ? 'baixando' : 'lendo', startedAt: nowIso() });
      const update = {};
      if (list.origin === 'link') {
        const canSkip = lists.find(listId, userId).itemCount > 0;
        const res = await fetcher.fetch(list.source_url, canSkip ? { etag: list.etag, lastModified: list.last_modified } : {});
        if (res.notModified) { finish({}, { unchanged: true, stored: contents.countInList(listId) }); return; }
        text = decodeText(res.body);
        Object.assign(update, { etag: res.etag, lastModified: res.lastModified });
      }
      const parsed = await readRecords(text, { maxItems: config.maxListItems, onProgress: progress('lendo', 10, 40) });
      const { records, issues, ...counts } = parsed;
      const saved = await storeRecords(contents, { ownerId: userId, listId, runId, records, onProgress: progress('salvando', 40, 98) });
      finish(update, { ...counts, processed: records.length, issues: JSON.stringify(issues), ...saved });
    } catch (e) {
      fail(e);
    }

    function finish(update, result) {
      const now = nowIso();
      lists.transaction(() => {
        lists.updateRun(runId, { ...result, status: 'success', phase: null, progress: 100, finishedAt: now });
        lists.update(listId, { ...update, ...(result.format ? { format: result.format } : {}), status: 'ready', lastProcessedAt: now, nextRefreshAt: nextRefresh(lists.findRow(listId).refresh_interval_hours) });
        lists.trimRuns(listId, HISTORY_PER_LIST);
        notify('Lista processada', `${list.name}: ${result.unchanged ? 'sem alterações na fonte' : `${result.stored.toLocaleString('pt-BR')} itens disponíveis`}`);
      });
      log.info({ event: 'import.success', listId, runId, ms: Date.now() - started, total: result.total, stored: result.stored }, 'lista processada');
    }
    function fail(e) {
      const known = e instanceof AppError;
      const code = known ? e.code : 'ERRO_INTERNO';
      const message = known ? e.message : 'Ocorreu um erro inesperado ao processar a lista. Tente novamente.';
      log[known ? 'warn' : 'error']({ event: 'import.error', listId, runId, code, ms: Date.now() - started, ...(known ? {} : { err: e }) }, 'falha ao processar lista');
      try {
        lists.transaction(() => {
          lists.updateRun(runId, {
            status: 'error', phase: null, errorCode: code, errorMessage: message, finishedAt: nowIso(),
            total: e.details?.total ?? 0, rejected: e.details?.rejected ?? 0, issues: JSON.stringify(e.details?.issues ?? []),
          });
          // Os itens já gravados continuam disponíveis; só o status muda.
          lists.update(listId, { status: 'error', nextRefreshAt: nextRefresh(lists.findRow(listId)?.refresh_interval_hours) });
          lists.trimRuns(listId, HISTORY_PER_LIST);
          notify('Falha ao processar lista', `${list.name}: ${message}`);
        });
      } catch (err) { log.error({ event: 'import.error', runId, err }, 'falha ao registrar erro'); }
    }
    function notify(title, body) {
      if (profileId && accounts.findProfile(profileId, userId)) library.notify({ id: uid(), profileId, title, body, kind: 'list', at: Date.now() });
    }
  }

  const service = {
    list: (userId) => lists.all(userId),
    get,
    run: (userId, id) => lists.findRun(id, userId) || (() => { throw notFound('Processamento não encontrado.'); })(),
    runs: (userId, listId, { limit, offset }) => ({ items: lists.runs(userId, listId, limit, offset), total: lists.countRuns(userId, listId) }),
    stats: (userId) => lists.stats(userId),
    categories: (userId, id) => { get(userId, id); return contents.listCategories(id); },

    // Entrada 1: lista enviada diretamente.
    createFromUpload(userId, { name, content, fileName }, profileId) {
      const format = detectFormat(content); // erro imediato, sem criar cadastro
      const contentHash = sha256(content);
      const dup = lists.findByHash(userId, contentHash);
      if (dup) throw conflict('LISTA_JA_ENVIADA', `Esta lista já foi enviada como "${dup.name}".`, { listId: dup.id });
      const id = uid(), now = nowIso();
      const run = enqueue({ userId, listId: id, trigger: 'initial', text: content, profileId, before: () => lists.insert({
        id, userId, name: name || clean((fileName || '').replace(/\.[^.]+$/, ''), 80) || 'Minha lista', origin: 'upload', fileName: fileName || null, sourceUrl: null, contentHash, format, refreshIntervalHours: 0, now,
      }) });
      return { list: get(userId, id), run };
    },

    // Entrada 2: link.
    createFromLink(userId, { name, url, refreshIntervalHours }, profileId) {
      const u = fetcher.check(url);
      const hours = checkInterval(refreshIntervalHours ?? accounts.settings(userId).defaultRefreshHours);
      assertNewUrl(userId, u.href);
      const id = uid(), now = nowIso();
      const run = enqueue({ userId, listId: id, trigger: 'initial', profileId, before: () => lists.insert({
        id, userId, name: name || u.hostname, origin: 'link', fileName: null, sourceUrl: u.href, contentHash: null, format: null, refreshIntervalHours: hours, now,
      }) });
      return { list: get(userId, id), run };
    },

    update(userId, id, data) {
      const l = get(userId, id);
      const change = { updatedAt: nowIso() };
      if (data.name !== undefined) change.name = data.name;
      if (data.active !== undefined) change.active = data.active;
      if (l.origin !== 'link' && (data.url !== undefined || data.refreshIntervalHours !== undefined)) {
        throw new AppError(400, 'OPERACAO_INVALIDA', 'Link e atualização automática só existem em listas recebidas por link.');
      }
      if (data.refreshIntervalHours !== undefined) {
        change.refreshIntervalHours = checkInterval(data.refreshIntervalHours);
        change.nextRefreshAt = nextRefresh(data.refreshIntervalHours);
      }
      if (data.url !== undefined) {
        const u = fetcher.check(data.url);
        if (l.status === 'processing') throw busy();
        if (lists.findRow(id).source_url !== u.href) { assertNewUrl(userId, u.href); Object.assign(change, { sourceUrl: u.href, etag: null, lastModified: null }); }
      }
      lists.update(id, change);
      return get(userId, id);
    },

    // Atualiza: baixa o link de novo ou recebe a nova versão do arquivo.
    process(userId, id, { content, fileName } = {}, profileId, trigger = 'manual') {
      const l = get(userId, id);
      if (l.status === 'processing') throw busy();
      if (l.origin === 'link') {
        if (content !== undefined) throw new AppError(400, 'OPERACAO_INVALIDA', 'Esta lista vem de um link; edite o link para trocar a fonte.');
        const lastRow = lists.findRow(id);
        const since = Date.now() - Date.parse(lastRow.last_processed_at || 0);
        if (trigger === 'manual' && l.status === 'ready' && since < config.refresh.cooldownMs) {
          throw tooMany('AGUARDE_PARA_ATUALIZAR', `Esta lista acabou de ser atualizada. Tente de novo em ${Math.ceil((config.refresh.cooldownMs - since) / 1000)} segundos.`);
        }
        return { list: get(userId, id), run: enqueue({ userId, listId: id, trigger, profileId }) };
      }
      if (!content) throw new AppError(400, 'CONTEUDO_OBRIGATORIO', 'Envie a nova versão do arquivo para atualizar esta lista.');
      const format = detectFormat(content);
      const contentHash = sha256(content);
      const dup = lists.findByHash(userId, contentHash);
      if (dup && dup.id !== id) throw conflict('LISTA_JA_ENVIADA', `Esta lista já foi enviada como "${dup.name}".`, { listId: dup.id });
      const run = enqueue({ userId, listId: id, trigger, text: content, profileId, before: () => lists.update(id, { contentHash, format, ...(fileName ? { fileName } : {}) }) });
      return { list: get(userId, id), run };
    },

    async remove(userId, id) {
      if (get(userId, id).status === 'processing') throw busy();
      lists.remove(id);
      await cleanup(contents, userId);
    },

    // --- Ciclo de vida ---
    recover() {
      const n = lists.failInterrupted(nowIso(), 'INTERROMPIDO', 'O servidor foi reiniciado durante o processamento. Tente novamente.');
      if (n) log.warn({ event: 'import.recovered', runs: n }, 'processamentos interrompidos marcados como falha');
    },
    refreshDue() {
      for (const l of lists.due(nowIso())) {
        try { service.process(l.user_id, l.id, {}, null, 'scheduled'); } catch (e) { log.warn({ event: 'refresh.skipped', listId: l.id, code: e.code }, 'atualização automática adiada'); }
      }
    },
    idle: () => (running || queue.length ? new Promise((r) => idleWaiters.push(r)) : Promise.resolve()),
    drain: () => (running ? new Promise((r) => idleWaiters.push(r)) : Promise.resolve()),
    stop() { stopped = true; },
  };

  const busy = () => conflict('LISTA_EM_PROCESSAMENTO', 'Esta lista ainda está sendo processada. Aguarde a conclusão.');
  function assertNewUrl(userId, href) {
    const dup = lists.findByUrl(userId, href);
    if (dup) throw conflict('LINK_JA_CADASTRADO', `Este link já está cadastrado na lista "${dup.name}".`, { listId: dup.id });
  }
  return service;
}
