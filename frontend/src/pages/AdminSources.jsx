// Administração > Fonte: o endereço único do catálogo, a situação dele, a sincronização e as fontes guardadas. Clientes não têm acesso.
import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import Icon from '../components/Icon.jsx';
import { WideCard } from '../components/Cards.jsx';
import { Empty, Loading, LoadError, LoadMore } from '../components/Feedback.jsx';
import { useApp } from '../context/AppContext.jsx';
import { admin } from '../services/api.js';
import { useApi, usePaged } from '../hooks/useApi.js';

export const num = (n) => (n ?? 0).toLocaleString('pt-BR');
export const when = (d) => (d ? new Date(d).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : '—');
const INTERVALS = [[0, 'Somente manual'], [1, 'A cada hora'], [3, 'A cada 3 horas'], [6, 'A cada 6 horas'], [12, 'A cada 12 horas'], [24, 'Uma vez por dia'], [168, 'Uma vez por semana']];
const intervalLabel = (h) => INTERVALS.find(([v]) => v === h)?.[1] || `A cada ${h} horas`;
const PHASES = { baixando: 'Baixando a lista', lendo: 'Lendo os registros', salvando: 'Salvando no catálogo' };
export const TRIGGERS = { initial: 'Primeira importação', manual: 'Sincronização manual', scheduled: 'Sincronização automática' };
const took = (ms) => (ms === null || ms === undefined ? '—' : ms < 1000 ? 'menos de 1 s' : ms < 60000 ? `${Math.round(ms / 1000)} s` : `${Math.floor(ms / 60000)} min ${Math.round((ms % 60000) / 1000)} s`);

export function IntervalSelect({ value, onChange, min = 0, label = 'Sincronização automática', disabled }) {
  return (
    <label className="field"><span>{label}</span>
      <select value={value} disabled={disabled} onChange={(e) => onChange(Number(e.target.value))}>
        {INTERVALS.filter(([v]) => !v || v >= min || v === value).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        {!INTERVALS.some(([v]) => v === value) && <option value={value}>{intervalLabel(value)}</option>}
      </select>
    </label>
  );
}

// O que CATALOG_STREAM_HOSTS deixou de fora: o resto da conta.
const filtered = (run) => (run.status === 'success' && !run.unchanged ? run.total - run.processed - run.duplicated - run.rejected : 0);

function Result({ run }) {
  const cells = [['Encontrados', run.total], ['Novos', run.added], ['Atualizados', run.updated], ['Removidos', run.removed], ['Duplicados', run.duplicated], ['Inválidos', run.rejected], ...(filtered(run) ? [['Fora do filtro', filtered(run)]] : []), ['No catálogo', run.stored]];
  return <dl className="info-grid info-grid--compact">{cells.map(([k, v]) => <div key={k} className="info-item"><dt>{k}</dt><dd>{num(v)}</dd></div>)}<div className="info-item"><dt>Duração</dt><dd>{took(run.durationMs)}</dd></div></dl>;
}

export function Issues({ run }) {
  const [open, setOpen] = useState(false);
  if (!run.issues?.length) return null;
  const count = run.duplicated + run.rejected;
  return (
    <div>
      <button type="button" className="btn btn--text btn--sm" aria-expanded={open} onClick={() => setOpen(!open)}><Icon name="info" size={16} /> {open ? 'Ocultar' : 'Ver'} registros não aproveitados</button>
      {open && <ul className="issues">{run.issues.map((x, i) => <li key={i}><strong>{x.title || 'Sem nome'}</strong><span className="muted small">Registro na linha/posição {x.line}: {x.reason}</span></li>)}
        {count > run.issues.length && <li className="muted small">Mostrando {run.issues.length} de {num(count)}.</li>}</ul>}
    </div>
  );
}

function ImportCard({ run, detail }) {
  const { dismissImport } = useApp();
  const busy = run.status === 'pending' || run.status === 'running';
  return (
    <section className={`settings-card import import--${run.status}`} role="status" aria-label={`Processamento de ${run.listName}`}>
      <h2><Icon name={busy ? 'restart' : run.status === 'success' ? 'check' : 'info'} size={20} /> {run.listName}
        {!busy && <button className="icon-btn icon-btn--sm icon-btn--plain import__close" aria-label="Fechar resultado" onClick={() => dismissImport(run.id)}><Icon name="x" size={14} /></button>}</h2>
      {busy && <><p className="muted small">{PHASES[run.phase] || 'Na fila'}… Você pode continuar navegando.</p>
        <div className="progress progress--inline" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={run.progress}><div style={{ width: `${Math.max(4, run.progress)}%` }} /></div></>}
      {run.status === 'error' && <p className="form__error" role="alert">{run.error.message}</p>}
      {run.status === 'success' && (run.unchanged ? <p className="muted small">A fonte não mudou desde a última atualização. {num(run.stored)} itens continuam disponíveis.</p> : <Result run={run} />)}
      {!busy && <Issues run={run} />}
      {run.status === 'success' && <div className="row-actions">{!detail && <Link className="btn btn--primary btn--sm" to={`/admin/fontes/${run.listId}`}>Ver conteúdos</Link>}<Link className="btn btn--ghost btn--sm" to="/">Ir para o início</Link></div>}
    </section>
  );
}

// Endereço da fonte: define o primeiro ou troca o atual.
function SourceForm({ data, onSaved, onCancel }) {
  const { watchImport } = useApp();
  const current = data.source?.origin === 'link' ? data.source : null;
  const [url, setUrl] = useState('');
  const [name, setName] = useState('');
  const [hours, setHours] = useState(current?.refreshIntervalHours ?? data.defaultIntervalHours);
  const [check, setCheck] = useState(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState('');
  const run = async (kind, fn) => { setErr(''); setBusy(kind); try { await fn(); } catch (x) { setErr(x.userMessage || 'Não foi possível concluir.'); } setBusy(''); };
  const save = (e) => {
    e.preventDefault();
    if (busy || (current && !confirm('Trocar o endereço da fonte? Os títulos atuais continuam no ar até a nova importação terminar. Depois, os que não existirem no endereço novo saem do catálogo.'))) return;
    run('save', async () => {
      const r = await admin.saveSource({ url: url.trim(), name: name.trim() || undefined, ...(data.lockedInterval ? {} : { refreshIntervalHours: hours }) });
      watchImport(r.run); onSaved();
    });
  };
  return (
    <form className={`form ${current ? 'source-form' : ''}`} onSubmit={save} aria-busy={!!busy}>
      <label className="field"><span>{current ? 'Novo link da fonte' : 'Link da fonte'}</span>
        <input type="url" value={url} required disabled={!!busy} placeholder="http://SERVIDOR/get.php?username=USUARIO&password=SENHA&type=m3u_plus&output=ts" autoComplete="off" spellCheck={false} onChange={(e) => { setUrl(e.target.value); setCheck(null); }} /></label>
      {!current && <>
        <label className="field"><span>Nome (opcional)</span><input value={name} maxLength={80} disabled={!!busy} onChange={(e) => setName(e.target.value)} /></label>
        <IntervalSelect value={hours} onChange={setHours} min={data.minIntervalHours} disabled={data.lockedInterval} />
      </>}
      <CheckResult result={check} />
      {err && <p className="form__error" role="alert">{err}</p>}
      <div className="row-actions">
        <button className="btn btn--primary btn--sm" disabled={!!busy}>{busy === 'save' ? 'Enviando…' : current ? 'Trocar e importar' : 'Salvar e importar'}</button>
        <button type="button" className="btn btn--ghost btn--sm" disabled={!!busy || !url.trim()} onClick={() => run('check', async () => setCheck(await admin.checkSource(url.trim())))}>{busy === 'check' ? 'Testando…' : 'Testar link'}</button>
        {onCancel && <button type="button" className="btn btn--text btn--sm" disabled={!!busy} onClick={onCancel}>Cancelar</button>}
      </div>
      <p className="muted small">Uma lista M3U, M3U Plus ou M3U8 com tudo: filmes, séries e canais. Use só fontes que você tem autorização para transmitir. O link fica no servidor e não é mostrado aos clientes.</p>
    </form>
  );
}

function CheckResult({ result }) {
  if (!result) return null;
  return <p className={`notice ${result.ok ? 'notice--success' : 'notice--warn'}`} role="status"><Icon name={result.ok ? 'check' : 'info'} size={18} />{result.message}{result.ok ? ` Resposta em ${result.ms.toLocaleString('pt-BR')} ms.` : ''}</p>;
}

// Situação da fonte em uso e o que dá para fazer com ela.
function CurrentSource({ data, onChange }) {
  const { attempt, toast, watchImport } = useApp();
  const l = data.source;
  const [changing, setChanging] = useState(false);
  const [check, setCheck] = useState(null);
  const [busy, setBusy] = useState('');
  const processing = l.status === 'processing';
  const act = async (kind, fn) => { setBusy(kind); await attempt(fn); setBusy(''); };
  const run = l.lastRun;
  return (
    <section className="settings-card" aria-label="Fonte do catálogo">
      <h2><Icon name="live" size={20} /> {l.name} <StatusChip list={l} /></h2>
      <p className="muted small my-lists__origin">{l.sourceUrl}{data.lockedUrl ? ' · definida em CATALOG_SOURCE_URL, no .env do servidor' : ''}</p>
      {l.status === 'error' && run?.error && <p className="form__error" role="alert">{run.error.message}{l.failures > 1 ? ` (${num(l.failures)} tentativas seguidas)` : ''} O catálogo anterior continua no ar para os clientes.</p>}
      <dl className="info-grid info-grid--compact">
        {[['Última sincronização', when(l.lastProcessedAt)], ['Duração', took(run?.durationMs)], ['Próxima automática', when(l.nextRefreshAt)], ['Itens', num(l.itemCount)]].map(([k, v]) => <div key={k} className="info-item"><dt>{k}</dt><dd>{v}</dd></div>)}
      </dl>
      <div className="row-actions">
        <button className="btn btn--primary btn--sm" disabled={!!busy || processing} onClick={() => act('sync', async () => { const r = await admin.syncSource(); watchImport(r.run); onChange(); })}><Icon name="restart" size={16} /> {processing ? 'Sincronizando…' : 'Sincronizar agora'}</button>
        <button className="btn btn--ghost btn--sm" disabled={!!busy} onClick={() => act('check', async () => { setCheck(null); setCheck(await admin.checkSource()); })}>{busy === 'check' ? 'Verificando…' : 'Verificar disponibilidade'}</button>
        <Link className="btn btn--ghost btn--sm" to={`/admin/fontes/${l.id}`}>Ver conteúdos</Link>
      </div>
      <CheckResult result={check} />
      <IntervalSelect value={l.refreshIntervalHours} min={data.minIntervalHours} disabled={data.lockedInterval || !!busy} label={data.lockedInterval ? 'Sincronização automática (definida no .env)' : undefined}
        onChange={(refreshIntervalHours) => act('interval', async () => { await admin.saveSource({ refreshIntervalHours }); toast('Intervalo salvo', 'success'); onChange(); })} />
      <p className="muted small">Se a fonte falhar, o catálogo anterior continua no ar e o sistema tenta de novo em 15 minutos, aumentando a espera a cada falha.</p>
      {!data.lockedUrl && (changing
        ? <SourceForm data={data} onSaved={() => { setChanging(false); setCheck(null); onChange(); }} onCancel={() => setChanging(false)} />
        : <button className="btn btn--text btn--sm" disabled={processing} onClick={() => setChanging(true)}><Icon name="edit" size={16} /> Trocar link da fonte</button>)}
    </section>
  );
}

// Fontes guardadas: usar uma desliga a que está em uso.
function ListActions({ list, locked, onChange, onRemoved }) {
  const { attempt, toast, refreshCatalog, forgetList } = useApp();
  const [busy, setBusy] = useState(false);
  const act = async (fn) => { setBusy(true); await attempt(fn); setBusy(false); };
  const toggle = (active) => {
    if (active && !confirm(`Usar "${list.name}" como fonte do catálogo? A fonte em uso será desligada e fica guardada.`)) return;
    act(async () => { await admin.useSource(list.id, active); toast(active ? 'Fonte em uso: os títulos já estão no catálogo' : 'Fonte desligada: os títulos dela saíram do catálogo'); refreshCatalog(); onChange(); });
  };
  const remove = () => confirm(`Remover a fonte "${list.name}"? Os títulos que só existem nela são apagados.`)
    && act(async () => { await admin.removeSource(list.id); toast('Fonte removida'); forgetList(list.id); refreshCatalog(); onRemoved(); });
  return (
    <div className="list-actions">
      <label className="list-actions__switch"><span className="small muted">{list.active ? 'Em uso' : 'Guardada'}</span>
        <input type="checkbox" className="switch" aria-label={`Usar a fonte ${list.name}`} checked={list.active} disabled={busy || locked} onChange={(e) => toggle(e.target.checked)} /></label>
      {list.id !== DEMO && <button className="btn btn--danger-ghost btn--sm" disabled={busy || list.status === 'processing' || (locked && list.active)} onClick={remove}><Icon name="trash" size={16} /> Remover</button>}
    </div>
  );
}

const StatusChip = ({ list }) => <span className={`chip chip--${list.status}`}>{{ processing: 'Processando', ready: 'Pronta', error: 'Indisponível' }[list.status]}</span>;
const DEMO = 'demo'; // acompanha o TelaPlay+: só liga e desliga
const Origin = ({ list }) => list.id === DEMO ? 'Vem com o TelaPlay+. Os vídeos originais saíram do ar; veja DEMO_MEDIA_BASE no .env.example.' : <><Icon name={list.origin === 'link' ? 'live' : 'download'} size={14} /> {list.origin === 'link' ? `Link: ${list.sourceUrl}` : `Enviada${list.fileName ? `: ${list.fileName}` : ' como texto'}`}</>;

const some = (n, one, many) => `${num(n)} ${n === 1 ? one : many}`;
const Counts = ({ t }) => [some(t.films, 'filme', 'filmes'), `${some(t.series, 'série', 'séries')} (${some(t.episodes, 'episódio', 'episódios')})`, some(t.channels, 'canal', 'canais'), t.shorts > 0 && some(t.shorts, 'curta', 'curtas')].filter(Boolean).join(' · ');

export function Sources() {
  const { imports, catalogVersion, watchImport } = useApp();
  const overview = useApi((s) => admin.overview(s), [catalogVersion]);
  const lists = useApi((s) => admin.sources(s), [catalogVersion]);
  const runs = useMemo(() => Object.values(imports).sort((a, b) => b.createdAt.localeCompare(a.createdAt)), [imports]);

  // Retoma o acompanhamento de importações iniciadas antes de abrir a tela (ou pela sincronização automática).
  useEffect(() => { lists.data?.forEach((l) => l.status === 'processing' && l.lastRun && watchImport({ ...l.lastRun, listId: l.id, listName: l.name, createdAt: l.updatedAt, issues: [] })); }, [lists.data, watchImport]);

  const reload = () => { lists.reload(); overview.reload(); };
  const error = overview.error || lists.error;
  if (error) return <LoadError error={error} onRetry={reload} />;
  if (!overview.data || !lists.data) return <Loading />;
  const o = overview.data, c = o.contents;
  const linked = o.source?.origin === 'link';
  const others = lists.data.filter((l) => !(linked && l.id === o.source.id));
  const review = others.filter((l) => l.importedFrom).length;
  return (
    <div className="lists-layout">
      <div className="lists-col">
        {linked ? <CurrentSource data={o} onChange={reload} /> : (
          <section className="settings-card"><h2><Icon name="plus" size={20} /> Fonte do catálogo</h2>
            {o.lockedUrl ? <p className="form__error" role="alert">O endereço em CATALOG_SOURCE_URL, no .env do servidor, não foi aceito. O motivo está no log do servidor. Corrija e reinicie.</p> : <SourceForm data={o} onSaved={reload} />}
          </section>
        )}
      </div>
      <div className="lists-col">
        <dl className="info-grid info-grid--compact" aria-label="Resumo do catálogo">
          {[['Filmes', c.films], ['Séries', c.series], ['Episódios', c.episodes], ['Canais', c.channels], ['Curtas', c.shorts], ['Clientes com acesso', `${o.clients.active} de ${o.clients.total}`]].map(([k, v]) => (
            <div key={k} className="info-item"><dt>{k}</dt><dd>{typeof v === 'number' ? num(v) : v}</dd></div>))}
        </dl>
        {runs.map((r) => <ImportCard key={r.id} run={r} />)}
        {others.length > 0 && <h2 className="section-title">Fontes guardadas</h2>}
        {review > 0 && <p className="notice notice--warn"><Icon name="info" size={18} />{review === 1 ? 'Uma delas veio' : `${num(review)} delas vieram`} das contas dos clientes, da versão anterior. Use só o que puder ser mostrado para todos.</p>}
        {others.length > 0 && (
          <ul className="history-list my-lists">
            {others.map((l) => (
              <li key={l.id} className={l.active ? '' : 'is-off'}>
                <Link to={`/admin/fontes/${l.id}`} className="my-lists__info">
                  <strong>{l.name}</strong>
                  <span className="muted small my-lists__origin"><Origin list={l} />{l.importedFrom ? ` · veio da conta ${l.importedFrom}` : ''}</span>
                  <span className="muted small"><Counts t={l.totals} /></span>
                </Link>
                <ListActions list={l} locked={o.lockedUrl} onChange={reload} onRemoved={reload} />
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

const TYPES = [['filme', 'filmes'], ['serie', 'episódios'], ['canal', 'canais'], ['curta', 'curtas']];
const byType = (t) => TYPES.filter(([k]) => t?.[k]).map(([k, label]) => `${num(t[k])} ${label}`).join(', ');

export function RunList({ runs, names }) {
  return (
    <ul className="requests" style={{ marginTop: 14 }}>{runs.map((r) => (
      <li key={r.id}><div><strong>{names ? `${r.listName} · ` : ''}{TRIGGERS[r.trigger]} · {when(r.createdAt)}</strong>
        <span className="muted small">{r.status === 'error' ? r.error.message : r.unchanged ? 'Sem alterações na fonte' : r.status === 'success' ? `${num(r.total)} encontrados, ${num(r.processed)} aproveitados${byType(r.byType) ? ` (${byType(r.byType)})` : ''}, ${num(r.duplicated)} duplicados, ${num(r.rejected)} inválidos, ${filtered(r) ? `${num(filtered(r))} fora do filtro, ` : ''}${num(r.added)} novos, ${num(r.updated)} atualizados, ${num(r.removed)} removidos, em ${took(r.durationMs)}` : 'Em andamento'}</span>
        <Issues run={r} /></div>
        <span className="chip">{{ success: 'Concluído', error: 'Falhou', pending: 'Na fila', running: 'Processando' }[r.status]}</span></li>))}</ul>
  );
}

export function SourceDetails() {
  const { id } = useParams();
  const nav = useNavigate();
  const { catalogVersion, imports } = useApp();
  const [q, setQ] = useState(''); const [term, setTerm] = useState(''); const [cat, setCat] = useState('');
  useEffect(() => { const t = setTimeout(() => setTerm(q.trim()), 250); return () => clearTimeout(t); }, [q]);
  const conf = useApi((s) => admin.overview(s), []);
  const list = useApi((s) => admin.source(id, s), [id, catalogVersion]);
  const history = useApi((s) => admin.sourceImports(id, s), [id, catalogVersion]);
  const items = usePaged((page, s) => admin.sourceContents(id, { q: term, category: cat, page }, s), [id, catalogVersion, term, cat]);

  if (list.error?.status === 404) return <Empty title="Fonte não encontrada" action={<Link className="btn btn--ghost" to="/admin">Ver fontes</Link>} />;
  const error = list.error || conf.error;
  if (error) return <LoadError error={error} onRetry={() => { list.reload(); conf.reload(); }} />;
  if (!list.data || !conf.data) return <Loading />;
  const l = list.data;
  const running = Object.values(imports).filter((r) => r.listId === id);
  return (
    <>
      <header className="page__head"><h2 className="section-title">{l.name}</h2><Link className="btn btn--ghost btn--sm" to="/admin"><Icon name="arrowLeft" size={16} /> Fonte</Link></header>
      <div className="lists-col">
        {running.map((r) => <ImportCard key={r.id} run={r} detail />)}
        <dl className="info-grid info-grid--compact">
          {[['Situação', l.active ? <StatusChip key="s" list={l} /> : 'Guardada'], ['Origem', l.origin === 'link' ? 'Link' : 'Enviada diretamente'], [l.origin === 'link' ? 'Endereço' : 'Arquivo', (l.origin === 'link' ? l.sourceUrl : l.fileName) || 'Texto colado'], ['Formato', l.format?.toUpperCase() || '—'], ['Itens', num(l.itemCount)], ['Filmes', num(l.totals.films)], ['Séries', num(l.totals.series)], ['Canais', num(l.totals.channels)],
            ['Última sincronização', when(l.lastProcessedAt)], ...(l.origin === 'link' ? [['Sincronização automática', intervalLabel(l.refreshIntervalHours)]] : [])].map(([k, v]) => <div key={k} className="info-item"><dt>{k}</dt><dd>{v}</dd></div>)}
        </dl>
        <ListActions list={l} locked={conf.data.lockedUrl} onChange={list.reload} onRemoved={() => nav('/admin', { replace: true })} />
        <div className="filters">
          <label className="searchbox"><Icon name="search" size={18} /><input value={q} maxLength={120} onChange={(e) => setQ(e.target.value)} placeholder="Pesquisar nesta fonte" aria-label="Pesquisar nesta fonte" /></label>
          {l.categories.length > 1 && <label className="select-inline"><span className="sr-only">Categoria</span>
            <select value={cat} onChange={(e) => setCat(e.target.value)}><option value="">Todas as categorias</option>{l.categories.map((c) => <option key={c.id} value={c.id}>{c.label} ({c.count})</option>)}</select></label>}
          {items.ready && <span className="muted small">{num(items.total)} {items.total === 1 ? 'item' : 'itens'}</span>}
        </div>
        {!l.active && <p className="muted small">Esta fonte está guardada, fora de uso: os títulos abaixo não aparecem no catálogo.</p>}
        {items.error ? <LoadError error={items.error} onRetry={items.reload} /> : !items.ready ? <Loading /> : items.items.length ? (
          <div><div className="grid">{items.items.map((it) => <WideCard key={it.id} item={it} />)}</div><LoadMore list={items} /></div>
        ) : <Empty icon="search" title="Nenhum item">{term || cat ? 'Tente outro termo ou remova os filtros.' : 'Esta fonte ainda não tem itens.'}</Empty>}
        {history.data?.length > 0 && (
          <section><h2 className="section-title">Histórico de importações</h2>
            <RunList runs={history.data} />
          </section>
        )}
      </div>
    </>
  );
}
