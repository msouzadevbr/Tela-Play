// Gerenciamento de listas: envio de arquivo/texto, link, acompanhamento e manutenção.
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import Icon from '../components/Icon.jsx';
import { WideCard } from '../components/Cards.jsx';
import { Empty, Loading, LoadError, LoadMore } from '../components/Feedback.jsx';
import { useApp } from '../context/AppContext.jsx';
import { lists as listsApi, settings as settingsApi } from '../services/api.js';
import { useApi, usePaged } from '../hooks/useApi.js';
import { readListFile } from '../services/readListFile.js';

const num = (n) => (n ?? 0).toLocaleString('pt-BR');
const when = (d) => (d ? new Date(d).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : '—');
const INTERVALS = [[0, 'Somente manual'], [6, 'A cada 6 horas'], [12, 'A cada 12 horas'], [24, 'Uma vez por dia'], [168, 'Uma vez por semana']];
const intervalLabel = (h) => INTERVALS.find(([v]) => v === h)?.[1] || `A cada ${h} horas`;
const PHASES = { baixando: 'Baixando a lista', lendo: 'Lendo os registros', salvando: 'Salvando no catálogo' };
const TRIGGERS = { initial: 'Cadastro', manual: 'Atualização manual', scheduled: 'Atualização automática' };

function IntervalSelect({ value, onChange, min = 0, label = 'Atualização automática' }) {
  return (
    <label className="field"><span>{label}</span>
      <select value={value} onChange={(e) => onChange(Number(e.target.value))}>
        {INTERVALS.filter(([v]) => !v || v >= min || v === value).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        {!INTERVALS.some(([v]) => v === value) && <option value={value}>{intervalLabel(value)}</option>}
      </select>
    </label>
  );
}

function Result({ run }) {
  const cells = [['Encontrados', run.total], ['Processados', run.processed], ['Duplicados', run.duplicated], ['Inválidos', run.rejected], ['Armazenados', run.stored]];
  return <dl className="info-grid info-grid--compact">{cells.map(([k, v]) => <div key={k} className="info-item"><dt>{k}</dt><dd>{num(v)}</dd></div>)}</dl>;
}

function Issues({ run }) {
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
      {run.status === 'success' && <div className="row-actions">{!detail && <Link className="btn btn--primary btn--sm" to={`/listas/${run.listId}`}>Ver conteúdos</Link>}<Link className="btn btn--ghost btn--sm" to="/">Ir para o início</Link></div>}
    </section>
  );
}

function FilePicker({ file, onPick, disabled }) {
  const ref = useRef(null);
  return (
    <div className="field"><span>Arquivo da lista</span>
      <div className="file-pick">
        <input ref={ref} type="file" className="sr-only" tabIndex={-1} aria-label="Arquivo da lista" accept=".m3u,.m3u8,.json,.txt,audio/x-mpegurl,application/vnd.apple.mpegurl,application/json,text/plain" disabled={disabled}
          onChange={(e) => { onPick(e.target.files[0] || null); e.target.value = ''; }} />
        <button type="button" className="btn btn--ghost btn--sm" disabled={disabled} onClick={() => ref.current.click()}><Icon name="plus" size={16} /> Escolher arquivo</button>
        <span className="muted small">{file ? `${file.name} (${(file.size / 1024).toLocaleString('pt-BR', { maximumFractionDigits: 0 })} KB)` : 'M3U, M3U8 ou JSON'}</span>
        {file && <button type="button" className="icon-btn icon-btn--sm icon-btn--plain" aria-label="Remover arquivo" disabled={disabled} onClick={() => onPick(null)}><Icon name="x" size={14} /></button>}
      </div>
    </div>
  );
}

function AddList({ conf, onAdded }) {
  const { watchImport } = useApp();
  const [tab, setTab] = useState('arquivo');
  const [name, setName] = useState('');
  const [file, setFile] = useState(null);
  const [text, setText] = useState('');
  const [url, setUrl] = useState('');
  const [hours, setHours] = useState(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const sending = useRef(false); // trava imediata contra clique duplo

  const submit = async (e) => {
    e.preventDefault();
    if (sending.current) return;
    setErr('');
    if (tab === 'arquivo' && !file && !text.trim()) { setErr('Escolha um arquivo ou cole o conteúdo da lista.'); return; }
    sending.current = true; setBusy(true);
    try {
      const { run } = tab === 'arquivo'
        ? await listsApi.upload({ name: name.trim() || undefined, ...(file ? { fileName: file.name, content: await readListFile(file, conf.maxListMb) } : { content: text }) })
        : await listsApi.link({ name: name.trim() || undefined, url: url.trim(), refreshIntervalHours: hours ?? conf.defaultRefreshHours });
      setName(''); setFile(null); setText(''); setUrl('');
      watchImport(run); onAdded();
    } catch (x) { setErr(x.userMessage || 'Não foi possível enviar a lista.'); } finally { sending.current = false; setBusy(false); }
  };

  return (
    <section className="settings-card">
      <h2><Icon name="plus" size={20} /> Adicionar conteúdo</h2>
      <div className="seg" role="tablist">
        {[['arquivo', 'Enviar lista'], ['link', 'Usar link']].map(([k, v]) => (
          <button key={k} type="button" role="tab" aria-selected={tab === k} className={tab === k ? 'is-on' : ''} disabled={busy} onClick={() => { setTab(k); setErr(''); }}>{v}</button>
        ))}
      </div>
      <form className="form" onSubmit={submit} aria-busy={busy}>
        <label className="field"><span>Nome da lista (opcional)</span><input value={name} maxLength={80} disabled={busy} onChange={(e) => setName(e.target.value)} /></label>
        {tab === 'arquivo' ? (
          <>
            <FilePicker file={file} onPick={setFile} disabled={busy} />
            {!file && <label className="field"><span>Ou cole o conteúdo</span><textarea rows={5} value={text} disabled={busy} spellCheck={false} placeholder={'#EXTM3U\n#EXTINF:-1 group-title="Categoria",Nome\nhttps://…'} onChange={(e) => setText(e.target.value)} /></label>}
          </>
        ) : (
          <>
            <label className="field"><span>Link da lista</span><input type="url" value={url} required disabled={busy} placeholder="https://exemplo.com/lista.m3u" autoComplete="off" onChange={(e) => setUrl(e.target.value)} /></label>
            <IntervalSelect value={hours ?? conf.defaultRefreshHours} onChange={setHours} min={conf.minRefreshHours} />
          </>
        )}
        {err && <p className="form__error" role="alert">{err}</p>}
        <button className="btn btn--primary" disabled={busy}>{busy ? 'Enviando…' : tab === 'arquivo' ? 'Enviar e processar' : 'Buscar e processar'}</button>
        <p className="muted small">Cadastre apenas fontes que você tem autorização para usar.</p>
      </form>
    </section>
  );
}

function ListEditor({ list, conf, onClose, onSaved }) {
  const { toast } = useApp();
  const link = list.origin === 'link';
  const [name, setName] = useState(list.name);
  const [url, setUrl] = useState('');
  const [hours, setHours] = useState(list.refreshIntervalHours);
  const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  const save = async (e) => {
    e.preventDefault(); setErr(''); setBusy(true);
    try {
      await listsApi.update(list.id, { name, ...(link ? { refreshIntervalHours: hours, ...(url.trim() ? { url: url.trim() } : {}) } : {}) });
      toast(url.trim() ? 'Link trocado. Use "Atualizar" para buscar os dados novos.' : 'Lista atualizada', 'success'); onSaved(); onClose();
    } catch (x) { setErr(x.userMessage || 'Não foi possível salvar.'); setBusy(false); }
  };
  return (
    <div className="modal" role="dialog" aria-modal="true" aria-label="Editar lista">
      <div className="modal__backdrop" onClick={onClose} />
      <form className="modal__card form" onSubmit={save}>
        <header className="modal__head"><h2>Editar lista</h2><button type="button" className="icon-btn icon-btn--plain" aria-label="Fechar" onClick={onClose}><Icon name="x" /></button></header>
        <label className="field"><span>Nome</span><input value={name} maxLength={80} required autoFocus onChange={(e) => setName(e.target.value)} /></label>
        {link && <>
          <label className="field"><span>Trocar link (opcional)</span><input type="url" value={url} placeholder={list.sourceUrl} autoComplete="off" onChange={(e) => setUrl(e.target.value)} /></label>
          <IntervalSelect value={hours} onChange={setHours} min={conf.minRefreshHours} />
        </>}
        {err && <p className="form__error" role="alert">{err}</p>}
        <div className="modal__actions"><span className="spacer" /><button type="button" className="btn btn--ghost" onClick={onClose}>Cancelar</button>
          <button className="btn btn--primary" disabled={busy}>{busy ? 'Salvando…' : 'Salvar'}</button></div>
      </form>
    </div>
  );
}

// Ações comuns à listagem e à tela de detalhes.
function ListActions({ list, conf, onChange, onRemoved }) {
  const { attempt, toast, watchImport, refreshCatalog, forgetList } = useApp();
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const picker = useRef(null);
  const processing = list.status === 'processing';
  const act = async (fn) => { setBusy(true); await attempt(fn); setBusy(false); };
  const start = (body) => act(async () => { const { run } = await listsApi.process(list.id, body); watchImport(run); onChange(); });
  const pick = (e) => { const f = e.target.files[0]; e.target.value = ''; if (f) act(async () => { const { run } = await listsApi.process(list.id, { fileName: f.name, content: await readListFile(f, conf.maxListMb) }); watchImport(run); onChange(); }); };
  const remove = () => confirm(`Excluir a lista "${list.name}"? Os títulos que só existem nela saem do catálogo, da Minha Lista e do histórico.`)
    && act(async () => { await listsApi.remove(list.id); toast('Lista excluída'); forgetList(list.id); refreshCatalog(); onRemoved(); });
  const off = busy || processing;
  return (
    <div className="list-actions">
      <label className="list-actions__switch"><span className="small muted">{list.active ? 'Ativa' : 'Inativa'}</span>
        <input type="checkbox" className="switch" aria-label={`Lista ${list.name} ativa`} checked={list.active} disabled={busy}
          onChange={(e) => { const active = e.target.checked; act(async () => { await listsApi.update(list.id, { active }); toast(active ? 'Lista ativada' : 'Lista desativada: os títulos dela não aparecem no catálogo'); refreshCatalog(); onChange(); }); }} /></label>
      <button className="btn btn--ghost btn--sm" disabled={off} onClick={() => (list.origin === 'link' ? start() : picker.current.click())}><Icon name="restart" size={16} /> {processing ? 'Processando…' : list.origin === 'link' ? 'Atualizar' : 'Enviar nova versão'}</button>
      {list.origin === 'upload' && <input ref={picker} type="file" className="sr-only" tabIndex={-1} aria-label={`Nova versão de ${list.name}`} accept=".m3u,.m3u8,.json,.txt" onChange={pick} />}
      <button className="btn btn--ghost btn--sm" disabled={busy} onClick={() => setEditing(true)}><Icon name="edit" size={16} /> Editar</button>
      <button className="btn btn--danger-ghost btn--sm" disabled={off} onClick={remove}><Icon name="trash" size={16} /> Excluir</button>
      {editing && <ListEditor list={list} conf={conf} onClose={() => setEditing(false)} onSaved={onChange} />}
    </div>
  );
}

const StatusChip = ({ list }) => <span className={`chip chip--${list.status}`}>{{ processing: 'Processando', ready: 'Pronta', error: list.itemCount ? 'Falha na atualização' : 'Falha' }[list.status]}</span>;
const Origin = ({ list }) => <><Icon name={list.origin === 'link' ? 'live' : 'download'} size={14} /> {list.origin === 'link' ? `Link: ${list.sourceUrl}` : `Enviada${list.fileName ? `: ${list.fileName}` : ' como texto'}`}</>;

export function Lists() {
  const { imports, catalogVersion, watchImport, setHelp, attempt, refreshCatalog } = useApp();
  const conf = useApi((s) => settingsApi.get(s), []);
  const lists = useApi((s) => listsApi.all(s), [catalogVersion]);
  const stats = useApi((s) => listsApi.stats(s), [catalogVersion]);
  const runs = useMemo(() => Object.values(imports).sort((a, b) => b.createdAt.localeCompare(a.createdAt)), [imports]);

  // Retoma o acompanhamento de processamentos iniciados antes de abrir a tela (ou pela atualização automática).
  useEffect(() => { lists.data?.forEach((l) => l.status === 'processing' && l.lastRun && watchImport({ ...l.lastRun, listId: l.id, listName: l.name, createdAt: l.updatedAt, issues: [] })); }, [lists.data, watchImport]);

  const error = conf.error || lists.error;
  if (error) return <div className="page"><LoadError error={error} onRetry={() => { conf.reload(); lists.reload(); }} /></div>;
  if (!conf.data || !lists.data) return <Loading />;
  const c = stats.data?.contents;
  return (
    <div className="page">
      <header className="page__head"><h1>Minhas listas</h1>
        <button className="btn btn--ghost btn--sm" onClick={() => setHelp({ context: 'listas' })}><Icon name="help" size={16} /> Ajuda</button></header>
      <div className="lists-layout">
        <div className="lists-col">
          <AddList conf={conf.data} onAdded={lists.reload} />
          <section className="settings-card">
            <h2><Icon name="sliders" size={20} /> Catálogo</h2>
            <label className="switch-row"><span><strong>Mostrar catálogo de demonstração</strong><small>Exibe também os filmes abertos que acompanham o TelaPlay+. Os vídeos originais foram retirados do ar pelo Google; veja DEMO_MEDIA_BASE no arquivo .env.example.</small></span>
              <input type="checkbox" className="switch" checked={conf.data.showDemoCatalog} onChange={(e) => { const showDemoCatalog = e.target.checked; attempt(async () => { await settingsApi.update({ showDemoCatalog }); conf.reload(); refreshCatalog(); }); }} /></label>
            <IntervalSelect label="Atualização automática padrão para novos links" value={conf.data.defaultRefreshHours} min={conf.data.minRefreshHours} onChange={(defaultRefreshHours) => attempt(async () => { await settingsApi.update({ defaultRefreshHours }); conf.reload(); })} />
          </section>
        </div>
        <div className="lists-col">
          {runs.map((r) => <ImportCard key={r.id} run={r} />)}
          {c && c.total > 0 && (
            <dl className="info-grid info-grid--compact" aria-label="Estatísticas">
              {[['Títulos', c.total], ['Canais', c.channels], ['Filmes', c.films], ['Séries (episódios)', c.series], ['Curtas', c.shorts], ['Listas ativas', `${stats.data.lists.active} de ${stats.data.lists.total}`]].map(([k, v]) => (
                <div key={k} className="info-item"><dt>{k}</dt><dd>{typeof v === 'number' ? num(v) : v}</dd></div>))}
            </dl>
          )}
          {lists.data.length ? (
            <ul className="history-list my-lists">
              {lists.data.map((l) => (
                <li key={l.id} className={l.active ? '' : 'is-off'}>
                  <Link to={`/listas/${l.id}`} className="my-lists__info">
                    <strong>{l.name}</strong> <StatusChip list={l} />
                    <span className="muted small my-lists__origin"><Origin list={l} /></span>
                    <span className="muted small">{num(l.itemCount)} {l.itemCount === 1 ? 'item' : 'itens'} · Atualizada em {when(l.lastProcessedAt)}{l.nextRefreshAt && l.active ? ` · Próxima: ${when(l.nextRefreshAt)}` : ''}</span>
                    {l.status === 'error' && l.lastRun?.error && <span className="my-lists__error small">{l.lastRun.error.message}</span>}
                  </Link>
                  <ListActions list={l} conf={conf.data} onChange={lists.reload} onRemoved={() => { lists.reload(); stats.reload(); }} />
                </li>
              ))}
            </ul>
          ) : <Empty icon="menu" title="Nenhuma lista cadastrada">Envie um arquivo ou informe um link ao lado para montar o seu catálogo.</Empty>}
        </div>
      </div>
    </div>
  );
}

export function ListDetails() {
  const { id } = useParams();
  const nav = useNavigate();
  const { profile, catalogVersion, imports } = useApp();
  const [q, setQ] = useState(''); const [term, setTerm] = useState(''); const [cat, setCat] = useState('');
  useEffect(() => { const t = setTimeout(() => setTerm(q.trim()), 250); return () => clearTimeout(t); }, [q]);
  const conf = useApi((s) => settingsApi.get(s), []);
  const list = useApi((s) => listsApi.get(id, s), [id, catalogVersion]);
  const history = useApi((s) => listsApi.history(id, s), [id, catalogVersion]);
  const items = usePaged((page, s) => listsApi.contents(id, { q: term, category: cat, page }, s), [id, profile.id, profile.maxRating, catalogVersion, term, cat]);

  if (list.error?.status === 404) return <div className="page"><Empty title="Lista não encontrada" action={<Link className="btn btn--ghost" to="/listas">Minhas listas</Link>} /></div>;
  const error = list.error || conf.error;
  if (error) return <div className="page"><LoadError error={error} onRetry={() => { list.reload(); conf.reload(); }} /></div>;
  if (!list.data || !conf.data) return <Loading />;
  const l = list.data;
  const running = Object.values(imports).filter((r) => r.listId === id);
  return (
    <div className="page">
      <header className="page__head"><h1>{l.name}</h1><Link className="btn btn--ghost btn--sm" to="/listas"><Icon name="arrowLeft" size={16} /> Minhas listas</Link></header>
      <div className="lists-col">
        {running.map((r) => <ImportCard key={r.id} run={r} detail />)}
        <dl className="info-grid info-grid--compact">
          {[['Situação', <StatusChip key="s" list={l} />], ['Origem', l.origin === 'link' ? 'Link' : 'Enviada diretamente'], [l.origin === 'link' ? 'Endereço' : 'Arquivo', (l.origin === 'link' ? l.sourceUrl : l.fileName) || 'Texto colado'], ['Formato', l.format?.toUpperCase() || '—'], ['Itens', num(l.itemCount)],
            ['Última atualização', when(l.lastProcessedAt)], ...(l.origin === 'link' ? [['Atualização automática', intervalLabel(l.refreshIntervalHours)]] : [])].map(([k, v]) => <div key={k} className="info-item"><dt>{k}</dt><dd>{v}</dd></div>)}
        </dl>
        <ListActions list={l} conf={conf.data} onChange={list.reload} onRemoved={() => nav('/listas', { replace: true })} />
        <div className="filters">
          <label className="searchbox"><Icon name="search" size={18} /><input value={q} maxLength={120} onChange={(e) => setQ(e.target.value)} placeholder="Pesquisar nesta lista" aria-label="Pesquisar nesta lista" /></label>
          {l.categories.length > 1 && <label className="select-inline"><span className="sr-only">Categoria</span>
            <select value={cat} onChange={(e) => setCat(e.target.value)}><option value="">Todas as categorias</option>{l.categories.map((c) => <option key={c.id} value={c.id}>{c.label} ({c.count})</option>)}</select></label>}
          {items.ready && <span className="muted small">{num(items.total)} {items.total === 1 ? 'item' : 'itens'}</span>}
        </div>
        {!l.active && <p className="muted small">Esta lista está inativa: os títulos abaixo não aparecem no catálogo.</p>}
        {items.error ? <LoadError error={items.error} onRetry={items.reload} /> : !items.ready ? <Loading /> : items.items.length ? (
          <div><div className="grid">{items.items.map((it) => <WideCard key={it.id} item={it} />)}</div><LoadMore list={items} /></div>
        ) : <Empty icon="search" title="Nenhum item">{term || cat ? 'Tente outro termo ou remova os filtros.' : profile.maxRating !== '18' && l.itemCount ? 'Os itens desta lista não têm classificação compatível com este perfil.' : 'Esta lista ainda não tem itens.'}</Empty>}
        {history.data?.length > 0 && (
          <section><h2 className="section-title">Histórico de processamento</h2>
            <ul className="requests" style={{ marginTop: 14 }}>{history.data.map((r) => (
              <li key={r.id}><div><strong>{TRIGGERS[r.trigger]} · {when(r.createdAt)}</strong>
                <span className="muted small">{r.status === 'error' ? r.error.message : r.unchanged ? 'Sem alterações na fonte' : r.status === 'success' ? `${num(r.total)} encontrados, ${num(r.processed)} processados, ${num(r.duplicated)} duplicados, ${num(r.rejected)} inválidos, ${num(r.added)} novos, ${num(r.removed)} removidos` : 'Em andamento'}</span>
                <Issues run={r} /></div>
                <span className="chip">{{ success: 'Concluído', error: 'Falhou', pending: 'Na fila', running: 'Processando' }[r.status]}</span></li>))}</ul>
          </section>
        )}
      </div>
    </div>
  );
}
