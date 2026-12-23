import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import Icon from '../components/Icon.jsx';
import { Avatar } from '../components/Layout.jsx';
import { ProfileEditor } from './Profiles.jsx';
import { useApp } from '../context/AppContext.jsx';
import { auth } from '../services/api.js';

function Card({ title, icon, children }) {
  return <section className="settings-card"><h2><Icon name={icon} size={20} /> {title}</h2>{children}</section>;
}

export default function Settings() {
  const app = useApp();
  const { user, profile, profiles, prefs, setPrefs, toast, attempt, logout, setHelp } = app;
  const nav = useNavigate();
  const [acc, setAcc] = useState({ name: user.name, username: user.username || '', email: user.email || '' });
  const [pw, setPw] = useState({ current: '', next: '' });
  const [err, setErr] = useState({});
  const [sessions, setSessions] = useState([]);
  const [editing, setEditing] = useState(null);
  useEffect(() => { attempt(async () => setSessions(await auth.sessions())); }, [user.id, attempt]);

  const saveAcc = async (e) => { e.preventDefault(); try { await app.updateAccount({ name: acc.name, ...(acc.username.trim() ? { username: acc.username } : {}), email: acc.email.trim() || null }); toast('Dados da conta atualizados', 'success'); setErr({}); } catch (x) { setErr({ acc: x.userMessage }); } };
  const savePw = async (e) => { e.preventDefault(); try { await auth.changePassword(pw.current, pw.next); setSessions(await auth.sessions()); setPw({ current: '', next: '' }); toast('Senha alterada', 'success'); setErr({}); } catch (x) { setErr({ pw: x.userMessage }); } };

  return (
    <div className="page page--settings">
      <header className="page__head"><h1>Configurações</h1>
        <button className="btn btn--ghost btn--sm" onClick={() => setHelp({ context: 'settings' })}><Icon name="help" size={16} /> Ajuda</button></header>
      <div className="settings-grid">
        <Card title="Perfis" icon="user">
          <ul className="settings-profiles">
            {profiles.map((p) => (
              <li key={p.id}><Avatar profile={p} size={36} /><span>{p.name}{p.id === profile.id && <small> · em uso</small>}{p.kids && <small> · infantil</small>}</span>
                <button className="btn btn--text btn--sm" onClick={() => setEditing(p)}>Editar</button></li>
            ))}
          </ul>
          <div className="row-actions"><Link to="/perfis" className="btn btn--ghost btn--sm">Trocar perfil</Link>
            {profiles.length < 5 && <button className="btn btn--ghost btn--sm" onClick={() => setEditing('new')}><Icon name="plus" size={16} /> Adicionar</button>}</div>
        </Card>

        {user.role === 'admin' && (
          <Card title="Administração" icon="sliders">
            <p className="muted small">Fonte do catálogo, importações e clientes.</p>
            <Link to="/admin" className="btn btn--primary btn--sm">Abrir administração</Link>
          </Card>
        )}

        <Card title="Conta" icon="settings">
          <form className="form" onSubmit={saveAcc}>
            <label className="field"><span>Nome</span><input value={acc.name} onChange={(e) => setAcc({ ...acc, name: e.target.value })} required /></label>
            <label className="field"><span>Usuário</span><input value={acc.username} minLength={3} maxLength={40} autoCapitalize="none" autoComplete="username" onChange={(e) => setAcc({ ...acc, username: e.target.value })} required={!!user.username} /></label>
            <label className="field"><span>E-mail{user.username ? ' (opcional)' : ''}</span><input type="email" value={acc.email} onChange={(e) => setAcc({ ...acc, email: e.target.value })} required={!user.username} /></label>
            {err.acc && <p className="form__error">{err.acc}</p>}
            <button className="btn btn--ghost btn--sm">Salvar dados</button>
          </form>
          <form className="form" onSubmit={savePw}>
            <h3>Alterar senha</h3>
            <label className="field"><span>Senha atual</span><input type="password" autoComplete="current-password" value={pw.current} onChange={(e) => setPw({ ...pw, current: e.target.value })} required /></label>
            <label className="field"><span>Nova senha</span><input type="password" autoComplete="new-password" minLength={8} value={pw.next} onChange={(e) => setPw({ ...pw, next: e.target.value })} required /></label>
            {err.pw && <p className="form__error">{err.pw}</p>}
            <button className="btn btn--ghost btn--sm">Salvar nova senha</button>
          </form>
        </Card>

        <Card title="Sessões" icon="lock">
          <p className="muted small">{sessions.length} {sessions.length === 1 ? 'sessão ativa' : 'sessões ativas'} na sua conta.</p>
          <ul className="sessions">{sessions.map((s) => <li key={s.id}><strong>{s.device.includes('Mobile') ? 'Celular' : 'Computador'}{s.current && ' (este)'}</strong><span className="muted small">desde {new Date(s.createdAt).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}</span></li>)}</ul>
          {sessions.length > 1 && <button className="btn btn--ghost btn--sm" onClick={() => attempt(async () => { await auth.endOtherSessions(); setSessions(await auth.sessions()); toast('Outras sessões encerradas'); })}>Encerrar outras sessões</button>}
        </Card>

        <Card title="Reprodução e acessibilidade" icon="sliders">
          <label className="switch-row"><span><strong>Reprodução automática</strong><small>Perfil {profile.name}: iniciar vídeos e o próximo título automaticamente.</small></span>
            <input type="checkbox" className="switch" checked={profile.autoplay !== false} onChange={(e) => { const autoplay = e.target.checked; attempt(() => app.saveProfile({ ...profile, autoplay })); }} /></label>
          <label className="switch-row"><span><strong>Reduzir movimento</strong><small>Desliga animações e a troca automática do banner.</small></span>
            <input type="checkbox" className="switch" checked={!!prefs.reduceMotion} onChange={(e) => setPrefs({ reduceMotion: e.target.checked })} /></label>
          <button className="btn btn--text btn--sm" onClick={() => confirm('Apagar histórico e progresso deste perfil?') && app.clearHistory()}><Icon name="trash" size={16} /> Apagar histórico de reprodução</button>
        </Card>

        <Card title="Ajuda e Suporte" icon="help">
          <p className="muted small">Perguntas frequentes, guias e contato com a equipe.</p>
          <Link to="/ajuda" className="btn btn--ghost btn--sm"><Icon name="help" size={16} /> Abrir Central de Ajuda</Link>
        </Card>

        <Card title="Sair" icon="logout">
          <p className="muted small">Conectado como {user.username || user.email}.</p>
          <button className="btn btn--danger-ghost btn--sm" onClick={async () => { if (await logout()) nav('/entrar'); }}><Icon name="logout" size={16} /> Sair da conta</button>
        </Card>
      </div>
      {editing && <ProfileEditor initial={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />}
    </div>
  );
}
