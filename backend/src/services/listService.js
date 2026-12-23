// Fonte única do catálogo: configuração (.env ou painel), fila de importação e sincronização automática.
import { AppError, conflict, notFound, tooMany } from '../utils/errors.js';
import { nowIso, uid } from '../utils/text.js';
import { CATALOG_OWNER as OWNER } from '../repositories/contentRepository.js';
import { sourceSecrets } from '../utils/url.js';
import { decodeText, detectFormat } from './parsers/index.js';
import { cleanup, readRecords, storeRecords } from './importPipeline.js';

const DEFAULT_REFRESH_HOURS = 12;
const RETRY_MINUTES = 15; // fonte fora do ar: tenta de novo em 15, 30, 60... minutos, sem passar do intervalo dela
const HISTORY_PER_LIST = 50;

export function listService({ lists, contents, library, accounts, settings, cache, fetcher, config, log }) {
  const queue = [];
  let running = false, stopped = false;
  const idleWaiters = [];

  const get = (id) => lists.find(id, OWNER) || (() => { throw notFound('Fonte não encontrada.'); })();
  const nextRefresh = (hours) => (hours ? new Date(Date.now() + hours * 3600000).toISOString() : null);
  const retryAt = (hours, failures) => (hours ? new Date(Date.now() + Math.min(hours * 60, RETRY_MINUTES * 2 ** Math.min(failures - 1, 12)) * 60000).toISOString() : null);
  const checkInterval = (hours) => {
    if (hours && hours < config.refresh.minHours) throw new AppError(400, 'INTERVALO_INVALIDO', `O intervalo mínimo de atualização é de ${config.refresh.minHours} horas.`);
    return hours;
  };

  function enqueue({ listId, trigger, profileId, before }) {
    const runId = uid();
    lists.transaction(() => {
      before?.();
      lists.insertRun({ id: runId, listId, userId: OWNER, trigger, now: nowIso() });
      lists.update(listId, { status: 'processing' });
    });
    queue.push({ listId, runId, trigger, profileId });
    setImmediate(pump);
    return lists.findRun(runId, OWNER);
  }

  // Uma importação por vez: as demais esperam na fila.
  async function pump() {
    if (running || stopped || !queue.length) return;
    running = true;
    await run(queue.shift());
    running = false;
    if (queue.length && !stopped) setImmediate(pump);
    else idleWaiters.splice(0).forEach((f) => f());
  }

  async function run({ listId, runId, trigger, profileId }) {
    const list = lists.findRow(listId);
    const started = Date.now();
    let last = 0;
    const progress = (phase, from, to) => (f) => {
      if (Date.now() - last < 150) return;
      last = Date.now();
      lists.updateRun(runId, { phase, progress: Math.round(from + (to - from) * f) });
    };
    try {
      lists.updateRun(runId, { status: 'running', phase: 'baixando', startedAt: nowIso() });
      const canSkip = lists.find(listId, OWNER).itemCount > 0;
      const res = await fetcher.fetch(list.source_url, canSkip ? { etag: list.etag, lastModified: list.last_modified } : {});
      if (res.notModified) { finish({}, { unchanged: true, stored: contents.countInList(listId) }); return; }
      const update = { etag: res.etag, lastModified: res.lastModified };
      const text = decodeText(res.body);
      res.body = null; // libera a memória: a lista pode ter dezenas de MB
      const parsed = await readRecords(text, { maxItems: config.maxListItems, streamHosts: config.streamHosts, listId, secrets: sourceSecrets(list.source_url), onProgress: progress('lendo', 10, 40) });
      const { records, items, issues, byType, filtered, ...counts } = parsed;
      const saved = await storeRecords(contents, { ownerId: OWNER, listId, runId, records, onProgress: progress('salvando', 40, 98) });
      finish(update, { ...counts, processed: items, issues: JSON.stringify(issues), byType: JSON.stringify(byType), ...saved });
    } catch (e) {
      fail(e);
    }

    function finish(update, result) {
      const now = nowIso();
      lists.transaction(() => {
        lists.updateRun(runId, { ...result, status: 'success', phase: null, progress: 100, finishedAt: now });
        lists.update(listId, { ...update, ...(result.format ? { format: result.format } : {}), status: 'ready', failures: 0, lastProcessedAt: now, nextRefreshAt: nextRefresh(lists.findRow(listId).refresh_interval_hours) });
        lists.trimRuns(listId, HISTORY_PER_LIST);
        const text = `${list.name}: ${result.unchanged ? 'sem alterações na fonte' : `${result.stored.toLocaleString('pt-BR')} ${result.stored === 1 ? 'item disponível' : 'itens disponíveis'}`}`;
        if (trigger !== 'scheduled') notify('Fonte atualizada', text);
        else if (list.failures) notify('Fonte voltou a responder', text);
      });
      if (!result.unchanged) cache.clear();
      log.info({ event: 'import.success', listId, runId, ms: Date.now() - started, total: result.total, stored: result.stored, added: result.added, updated: result.updated, removed: result.removed }, 'lista processada');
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
          const failures = list.failures + 1;
          lists.update(listId, { status: 'error', failures, nextRefreshAt: retryAt(lists.findRow(listId).refresh_interval_hours, failures) });
          lists.trimRuns(listId, HISTORY_PER_LIST);
          // Na atualização automática, avisa só na primeira falha seguida.
          if (trigger !== 'scheduled' || failures === 1) notify('Falha ao atualizar fonte', `${list.name}: ${message}`);
        });
        cache.clear(); // parte dos itens novos pode ter sido gravada
      } catch (err) { log.error({ event: 'import.error', runId, err }, 'falha ao registrar erro'); }
    }
    function notify(title, body) {
      // Quem pediu a atualização é avisado; nas automáticas, todos os administradores.
      for (const pid of accounts.adminProfiles().filter((p) => !profileId || p === profileId)) library.notify({ id: uid(), profileId: pid, title, body, kind: 'list', at: Date.now() });
    }
  }

  // Dados que o painel precisa junto da fonte.
  const describe = () => ({
    source: lists.active(OWNER),
    lockedUrl: !!config.source.url, lockedInterval: config.source.intervalHours !== null, // definidos no .env: o painel só mostra
    defaultIntervalHours: Math.max(config.source.intervalHours ?? DEFAULT_REFRESH_HOURS, config.refresh.minHours), minIntervalHours: config.refresh.minHours,
  });
  const assertUnlocked = () => { if (config.source.url) throw conflict('FONTE_NO_ENV', 'A fonte está definida em CATALOG_SOURCE_URL, no .env do servidor. Troque lá e reinicie.'); };

  // Define o endereço da fonte. Na mesma fonte, só o endereço muda: os títulos, a Minha Lista e o progresso continuam ligados a ela.
  function setUrl(url, { name, hours }, profileId) {
    const u = fetcher.check(url);
    const current = lists.active(OWNER);
    const interval = hours ?? (current?.origin === 'link' ? current.refreshIntervalHours : describe().defaultIntervalHours);
    const stored = lists.findByUrl(OWNER, u.href); // já foi usada antes: volta com o que tinha
    const id = stored?.id ?? (current?.origin === 'link' ? current.id : uid());
    if (current?.status === 'processing' || (stored && get(id).status === 'processing')) throw busy();
    return enqueue({ listId: id, trigger: stored || id === current?.id ? 'manual' : 'initial', profileId, before() {
      if (!lists.findRow(id)) lists.insert({ id, userId: OWNER, name: name || u.hostname, origin: 'link', fileName: null, sourceUrl: u.href, format: null, refreshIntervalHours: interval, now: nowIso() });
      else {
        const row = lists.findRow(id);
        const renamed = name || (row.name === new URL(row.source_url).hostname ? u.hostname : undefined); // o nome automático acompanha o endereço
        lists.update(id, { sourceUrl: u.href, name: renamed, refreshIntervalHours: interval, etag: null, lastModified: null, failures: 0, updatedAt: nowIso() });
      }
      lists.activate(id);
      cache.clear();
    } });
  }

  const service = {
    list: () => lists.all(OWNER),
    get,
    current: describe,
    run: (id) => lists.findRun(id, OWNER) || (() => { throw notFound('Processamento não encontrado.'); })(),
    runs: (listId, { limit, offset }) => ({ items: lists.runs(OWNER, listId, limit, offset), total: lists.countRuns(OWNER, listId) }),
    settings: () => ({ openRegistration: settings.get('open_registration') === '1' }),
    updateSettings({ openRegistration }) {
      if (openRegistration !== undefined) settings.set('open_registration', openRegistration ? '1' : '0');
      return service.settings();
    },
    categories: (id) => { get(id); return contents.listCategories(id); },

    // Fonte do .env, aplicada a cada início. Um endereço inválido não derruba o servidor: vale o que já estava no banco.
    applyConfig() {
      const { url, intervalHours } = config.source;
      try {
        if (url) {
          const href = fetcher.check(url).href;
          const current = lists.active(OWNER);
          if (!current || lists.findRow(current.id).source_url !== href) setUrl(url, { hours: intervalHours ?? undefined }, null);
        }
        const current = lists.active(OWNER);
        // Mudou o filtro de domínios: a lista é lida de novo mesmo que a fonte não tenha mudado.
        const filter = config.streamHosts.join(',');
        if ((settings.get('stream_hosts') ?? '') !== filter) {
          if (current?.origin === 'link') {
            lists.update(current.id, { etag: null, lastModified: null });
            if (current.status !== 'processing') enqueue({ listId: current.id, trigger: 'manual', profileId: null });
          }
          settings.set('stream_hosts', filter);
        }
        if (current?.origin === 'link' && intervalHours !== null && current.refreshIntervalHours !== intervalHours) {
          lists.update(current.id, { refreshIntervalHours: checkInterval(intervalHours), nextRefreshAt: nextRefresh(intervalHours) });
        }
      } catch (e) {
        if (!(e instanceof AppError)) throw e;
        log.error({ event: 'source.config', code: e.code }, `configuração da fonte no .env não aplicada: ${e.message}`); // sem o endereço: pode ter senha
      }
    },

    // Troca a fonte (com `url`) ou só o nome e o intervalo dela.
    save({ url, name, refreshIntervalHours: hours }, profileId) {
      if (hours !== undefined) { if (config.source.intervalHours !== null) throw conflict('INTERVALO_NO_ENV', 'O intervalo está definido em SYNC_INTERVAL_HOURS, no .env do servidor.'); checkInterval(hours); }
      if (url !== undefined) { assertUnlocked(); const run = setUrl(url, { name, hours }, profileId); return { ...describe(), run }; }
      const l = active();
      lists.update(l.id, { name, updatedAt: nowIso(), ...(hours !== undefined ? { refreshIntervalHours: hours, nextRefreshAt: nextRefresh(hours) } : {}) });
      return { ...describe(), run: null };
    },

    // A fonte responde? Baixa só o começo da lista, sem importar nada. Sem `url`, testa a que está em uso.
    async check(url) {
      const target = url ?? lists.findRow(active().id).source_url;
      const started = Date.now();
      try {
        const head = await fetcher.probe(target);
        return { ok: true, ms: Date.now() - started, format: detectFormat(decodeText(head)), message: 'A fonte respondeu com uma lista válida.' };
      } catch (e) {
        if (!(e instanceof AppError)) throw e;
        return { ok: false, ms: Date.now() - started, code: e.code, message: e.message };
      }
    },

    // Sincroniza agora a fonte em uso.
    sync(profileId, trigger = 'manual') {
      const l = active();
      if (l.status === 'processing') throw busy();
      const since = Date.now() - Date.parse(l.lastProcessedAt || 0);
      if (trigger === 'manual' && l.status === 'ready' && since < config.refresh.cooldownMs) {
        throw tooMany('AGUARDE_PARA_ATUALIZAR', `Esta fonte acabou de ser atualizada. Tente de novo em ${Math.ceil((config.refresh.cooldownMs - since) / 1000)} segundos.`);
      }
      return { source: l, run: enqueue({ listId: l.id, trigger, profileId }) };
    },

    // Fontes guardadas: liga uma (a atual é desligada) ou desliga a que está em uso.
    setActive(id, on) {
      const l = get(id);
      assertUnlocked();
      if (on) {
        lists.activate(id);
        if (l.origin === 'link' && l.refreshIntervalHours) lists.update(id, { nextRefreshAt: nowIso() }); // atualiza no próximo minuto
      } else lists.update(id, { active: false });
      cache.clear();
      return get(id);
    },

    async remove(id) {
      const l = get(id);
      if (l.status === 'processing') throw busy();
      if (l.active) assertUnlocked();
      lists.remove(id);
      await cleanup(contents, OWNER);
      cache.clear();
    },

    // --- Ciclo de vida ---
    recover() {
      const n = lists.failInterrupted(nowIso(), 'INTERROMPIDO', 'O servidor foi reiniciado durante o processamento. Tente novamente.');
      if (n) log.warn({ event: 'import.recovered', runs: n }, 'processamentos interrompidos marcados como falha');
    },
    refreshDue() {
      for (const l of lists.due(nowIso())) {
        try { service.sync(null, 'scheduled'); } catch (e) { log.warn({ event: 'refresh.skipped', listId: l.id, code: e.code }, 'atualização automática adiada'); }
      }
    },
    idle: () => (running || queue.length ? new Promise((r) => idleWaiters.push(r)) : Promise.resolve()),
    drain: () => (running ? new Promise((r) => idleWaiters.push(r)) : Promise.resolve()),
    stop() { stopped = true; },
  };

  const busy = () => conflict('LISTA_EM_PROCESSAMENTO', 'Esta fonte ainda está sendo processada. Aguarde a conclusão.');
  function active() {
    const l = lists.active(OWNER);
    if (l?.origin !== 'link') throw notFound('Nenhuma fonte configurada.');
    return l;
  }
  return service;
}
