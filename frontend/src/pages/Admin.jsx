// Administração: moldura com as abas e as telas de importações, clientes e configurações. A fonte fica em AdminSources.jsx.
import { useEffect, useState } from 'react';
import { Link, Outlet, useLocation } from 'react-router-dom';
import Icon from '../components/Icon.jsx';
import { Empty, Loading, LoadError, LoadMore } from '../components/Feedback.jsx';
import { useApp } from '../context/AppContext.jsx';
import { admin } from '../services/api.js';
import { useApi, usePaged } from '../hooks/useApi.js';
import { RunList, when } from './AdminSources.jsx';

const TABS = [['/admin', 'Fonte'], ['/admin/importacoes', 'Importações'], ['/admin/clientes', 'Clientes'], ['/admin/configuracoes', 'Configurações']];

export default function Admin() {
  const { pathname } = useLocation();
  // Os detalhes de uma fonte (/admin/fontes/:id) pertencem à aba Fonte.
  const current = TABS.slice(1).find(([to]) => pathname.startsWith(to))?.[0] || '/admin';
  return (
    <div className="page">
      <header className="page__head"><h1>Administração</h1></header>
      <nav className="seg seg--tabs" aria-label="Administração">
        {TABS.map(([to, label]) => <Link key={to} to={to} aria-current={to === current ? 'page' : undefined} className={to === current ? 'is-on' : ''}>{label}</Link>)}
      </nav>
      <Outlet />
    </div>
  );
}

export function Imports() {
  const { catalogVersion } = useApp();
  const runs = usePaged((page, s) => admin.imports({ page, limit: 20 }, s), [catalogVersion]);
  if (runs.error) return <LoadError error={runs.error} onRetry={runs.reload} />;
  if (!runs.ready) return <Loading />;
  if (!runs.items.length) return <Empty icon="history" title="Nenhuma importação ainda">Cada sincronização da fonte, manual ou automática, fica registrada aqui.</Empty>;
  return <><RunList runs={runs.items} names /><LoadMore list={runs} /></>;
}

export function SystemSettings() {
  const { attempt, toast } = useApp();
  const conf = useApi((s) => admin.settings(s), []);
  if (conf.error) return <LoadError error={conf.error} onRetry={conf.reload} />;
  if (!conf.data) return <Loading />;
  const save = (body) => attempt(async () => { await admin.updateSettings(body); toast('Configurações salvas', 'success'); conf.reload(); });
  return (
    <div className="settings-grid">
      <section className="settings-card">
        <h2><Icon name="user" size={20} /> Contas</h2>
        <label className="switch-row"><span><strong>Permitir cadastro aberto</strong><small>Desligado: só você cria as contas. Ligado: a tela de entrada mostra "Criar conta", e qualquer pessoa com o endereço pode se cadastrar.</small></span>
          <input type="checkbox" className="switch" checked={conf.data.openRegistration} onChange={(e) => save({ openRegistration: e.target.checked })} /></label>
      </section>
    </div>
  );
}

function ClientEditor({ initial, onClose, onSaved }) {
  const { toast, user } = useApp();
  const self = initial?.id === user.id;
  const [f, setF] = useState({ name: initial?.name || '', username: initial?.username || '', email: initial?.email || '', password: '', admin: initial?.role === 'admin' });
  const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const save = async (e) => {
    e.preventDefault(); setErr(''); setBusy(true);
    const body = { name: f.name, ...(f.username.trim() ? { username: f.username } : {}), email: f.email.trim() || null, ...(f.password ? { password: f.password } : {}), ...(self ? {} : { role: f.admin ? 'admin' : 'client' }) };
    try {
      if (initial) await admin.updateUser(initial.id, body); else await admin.createUser(body);
      toast(initial ? 'Conta atualizada' : 'Conta criada: já pode entrar', 'success'); onSaved(); onClose();
    } catch (x) { setErr(x.userMessage || 'Não foi possível salvar.'); setBusy(false); }
  };
  const title = initial ? 'Editar conta' : 'Nova conta';
  return (
    <div className="modal" role="dialog" aria-modal="true" aria-label={title}>
      <div className="modal__backdrop" onClick={onClose} />
      <form className="modal__card form" onSubmit={save}>
        <header className="modal__head"><h2>{title}</h2><button type="button" className="icon-btn icon-btn--plain" aria-label="Fechar" onClick={onClose}><Icon name="x" /></button></header>
        <label className="field"><span>Nome</span><input value={f.name} maxLength={80} required autoFocus autoComplete="off" onChange={set('name')} /></label>
        <label className="field"><span>Usuário</span><input value={f.username} minLength={3} maxLength={40} required={!initial || !!initial.username} autoCapitalize="none" autoComplete="off" spellCheck={false} placeholder="maria.silva" onChange={set('username')} /></label>
        <label className="field"><span>E-mail (opcional)</span><input type="email" value={f.email} autoComplete="off" required={!f.username.trim()} onChange={set('email')} /></label>
        <label className="field"><span>{initial ? 'Nova senha (deixe em branco para manter)' : 'Senha (mín. 8 caracteres)'}</span><input type="text" value={f.password} minLength={8} required={!initial} autoComplete="off" spellCheck={false} onChange={set('password')} /></label>
        {!self && <label className="switch-row"><span><strong>Administrador</strong><small>Pode configurar a fonte e gerenciar contas.</small></span>
          <input type="checkbox" className="switch" checked={f.admin} onChange={(e) => setF({ ...f, admin: e.target.checked })} /></label>}
        {err && <p className="form__error" role="alert">{err}</p>}
        <div className="modal__actions"><span className="spacer" /><button type="button" className="btn btn--ghost" onClick={onClose}>Cancelar</button>
          <button className="btn btn--primary" disabled={busy}>{busy ? 'Salvando…' : 'Salvar'}</button></div>
      </form>
    </div>
  );
}

export function Clients() {
  const { user, attempt, toast } = useApp();
  const [q, setQ] = useState(''); const [term, setTerm] = useState('');
  const [editing, setEditing] = useState(null);
  useEffect(() => { const t = setTimeout(() => setTerm(q.trim()), 250); return () => clearTimeout(t); }, [q]);
  const users = usePaged((page, s) => admin.users({ q: term, page }, s), [term]);
  const act = (fn, msg) => attempt(async () => { await fn(); toast(msg, 'success'); users.reload(); });
  if (users.error) return <LoadError error={users.error} onRetry={users.reload} />;
  return (
    <div className="lists-col">
      <div className="filters">
        <button className="btn btn--primary btn--sm" onClick={() => setEditing('new')}><Icon name="plus" size={16} /> Nova conta</button>
        <label className="searchbox"><Icon name="search" size={18} /><input value={q} maxLength={120} onChange={(e) => setQ(e.target.value)} placeholder="Buscar por nome, usuário ou e-mail" aria-label="Buscar contas" /></label>
        {users.ready && <span className="muted small">{users.total.toLocaleString('pt-BR')} {users.total === 1 ? 'conta' : 'contas'}</span>}
      </div>
      {!users.ready ? <Loading /> : users.items.length ? (
        <div><ul className="history-list my-lists">
          {users.items.map((u) => {
            const self = u.id === user.id;
            return (
              <li key={u.id} className={u.active ? '' : 'is-off'}>
                <div className="my-lists__info"><strong>{u.name}</strong> {u.role === 'admin' && <span className="chip">Administrador</span>}{!u.active && <span className="chip chip--error">Bloqueada</span>}
                  <span className="muted small my-lists__origin">{[u.username, u.email].filter(Boolean).join(' · ')}</span>
                  <span className="muted small">Criada em {when(u.createdAt)} · {u.profileCount} {u.profileCount === 1 ? 'perfil' : 'perfis'} · Último acesso: {when(u.lastLoginAt)}</span></div>
                <div className="list-actions">
                  {!self && <label className="list-actions__switch"><span className="small muted">{u.active ? 'Com acesso' : 'Sem acesso'}</span>
                    <input type="checkbox" className="switch" aria-label={`Acesso de ${u.name}`} checked={u.active} onChange={(e) => { const active = e.target.checked; act(() => admin.updateUser(u.id, { active }), active ? 'Acesso liberado' : 'Acesso bloqueado: a pessoa já foi desconectada'); }} /></label>}
                  <button className="btn btn--ghost btn--sm" onClick={() => setEditing(u)}><Icon name="edit" size={16} /> Editar</button>
                  {!self && <button className="btn btn--danger-ghost btn--sm" onClick={() => confirm(`Excluir a conta de ${u.name}? Os perfis, a Minha Lista e o histórico dela serão apagados.`) && act(() => admin.removeUser(u.id), 'Conta excluída')}><Icon name="trash" size={16} /> Excluir</button>}
                </div>
              </li>
            );
          })}
        </ul><LoadMore list={users} /></div>
      ) : <Empty icon="user" title="Nenhuma conta encontrada">Tente outro nome.</Empty>}
      {editing && <ClientEditor initial={editing === 'new' ? null : editing} onClose={() => setEditing(null)} onSaved={users.reload} />}
    </div>
  );
}
