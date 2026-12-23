import { useEffect, useRef, useState } from 'react';
import { NavLink, Link, Outlet, useNavigate, useLocation } from 'react-router-dom';
import Icon from './Icon.jsx';
import HelpPanel from './HelpPanel.jsx';
import { useApp } from '../context/AppContext.jsx';
import useIsMobile from '../hooks/useIsMobile.js';

const SIDE = [
  { to: '/', label: 'Início', icon: 'home', end: true },
  { to: '/ao-vivo', label: 'Ao Vivo', icon: 'live' },
  { to: '/categoria/filmes', label: 'Filmes', icon: 'film' },
  { to: '/categoria/series', label: 'Séries', icon: 'tv' },
  { to: '/categoria/esportes', label: 'Esportes', icon: 'ball' },
  { to: '/minha-lista', label: 'Minha Lista', icon: 'bookmark' },
  { to: '/buscar', label: 'Buscar', icon: 'search' },
];
const BOTTOM = [
  { to: '/', label: 'Início', icon: 'home', end: true },
  { to: '/ao-vivo', label: 'Ao Vivo', icon: 'live' },
  { to: '/categorias', label: 'Categorias', icon: 'grid' },
  { to: '/downloads', label: 'Downloads', icon: 'download' },
  { to: '/configuracoes', label: 'Configurações', icon: 'settings' },
];

export function Logo({ className = '' }) {
  return <img className={`logo ${className}`} src="./logo-sm.png" alt="TelaPlay+" width="150" height="116" />;
}

export function Avatar({ profile, size = 40 }) {
  if (!profile) return null;
  return (
    <span className="avatar" style={{ width: size, height: size, background: profile.color, fontSize: size * 0.42 }} aria-hidden="true">
      {profile.kids ? <Icon name="kids" size={size * 0.55} /> : profile.name[0].toUpperCase()}
    </span>
  );
}

function useClickOutside(ref, onOut) {
  useEffect(() => {
    const h = (e) => { if (ref.current && !ref.current.contains(e.target)) onOut(); };
    const k = (e) => e.key === 'Escape' && onOut();
    document.addEventListener('mousedown', h); document.addEventListener('keydown', k);
    return () => { document.removeEventListener('mousedown', h); document.removeEventListener('keydown', k); };
  }, [ref, onOut]);
}

function Sidebar() {
  const { prefs, setPrefs, user } = useApp();
  const collapsed = prefs.sidebarCollapsed;
  return (
    <aside className={`sidebar ${collapsed ? 'is-collapsed' : ''}`} aria-label="Navegação principal">
      <div className="sidebar__brand">
        <Link to="/" aria-label="TelaPlay+ — Início"><Logo className={collapsed ? 'logo--mini' : ''} /></Link>
      </div>
      <button className="sidebar__toggle" onClick={() => setPrefs({ sidebarCollapsed: !collapsed })}
        aria-label={collapsed ? 'Expandir menu' : 'Recolher menu'} aria-expanded={!collapsed}>
        <Icon name={collapsed ? 'chevronRight' : 'chevronLeft'} size={18} />
      </button>
      <nav className="sidebar__nav">
        {SIDE.map((l) => (
          <NavLink key={l.to} to={l.to} end={l.end} className="side-link" data-tip={l.label}>
            <Icon name={l.icon} /><span className="side-link__label">{l.label}</span>
          </NavLink>
        ))}
      </nav>
      <div className="sidebar__foot">
        <NavLink to="/premium" className="premium-card" data-tip="Área Premium">
          <Icon name="crown" className="premium-card__icon" />
          <div className="side-link__label">
            <strong>TelaPlay+ Premium</strong>
            <span>Conheça a área de assinantes</span>
          </div>
        </NavLink>
        {user.role === 'admin' && (
          <NavLink to="/admin" className="side-link side-link--small" data-tip="Administração">
            <Icon name="sliders" size={20} /><span className="side-link__label">Administração</span>
          </NavLink>
        )}
        <NavLink to="/configuracoes" className="side-link side-link--small" data-tip="Configurações">
          <Icon name="settings" size={20} /><span className="side-link__label">Configurações</span>
        </NavLink>
      </div>
    </aside>
  );
}

function Notifications() {
  const { notes, markAllRead, removeNote } = useApp();
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  useClickOutside(ref, () => setOpen(false));
  const unread = notes.filter((n) => !n.read).length;
  return (
    <div className="pop" ref={ref}>
      <button className="icon-btn icon-btn--plain" aria-label={`Notificações${unread ? `, ${unread} não lidas` : ''}`} aria-expanded={open} onClick={() => setOpen(!open)}>
        <Icon name="bell" />{unread > 0 && <span className="dot-badge" />}
      </button>
      {open && (
        <div className="menu menu--notes" role="dialog" aria-label="Notificações">
          <header className="menu__head"><strong>Notificações</strong>{notes.length > 0 && <button className="link" onClick={markAllRead}>Marcar todas como lidas</button>}</header>
          {notes.length === 0 ? <p className="menu__empty">Nenhuma notificação por enquanto.</p> : (
            <ul className="notes">
              {notes.map((n) => (
                <li key={n.id} className={n.read ? '' : 'is-unread'}>
                  <div><strong>{n.title}</strong><span>{n.body}</span><time>{new Date(n.at).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}</time></div>
                  <button className="icon-btn icon-btn--sm icon-btn--plain" aria-label="Excluir notificação" onClick={() => removeNote(n.id)}><Icon name="x" size={14} /></button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}

function ProfileMenu() {
  const { profile, user, logout } = useApp();
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  const nav = useNavigate();
  useClickOutside(ref, () => setOpen(false));
  const go = (to) => { setOpen(false); nav(to); };
  return (
    <div className="pop" ref={ref}>
      <button className="profile-btn" aria-label="Menu do perfil" aria-expanded={open} onClick={() => setOpen(!open)}>
        <Avatar profile={profile} /><Icon name="chevronDown" size={16} className="hide-sm" />
      </button>
      {open && (
        <div className="menu" role="menu">
          <div className="menu__user"><Avatar profile={profile} size={36} /><div><strong>{profile.name}</strong><span>{user.username || user.email}</span></div></div>
          <button role="menuitem" onClick={() => go('/perfis')}><Icon name="user" size={18} /> Trocar perfil</button>
          {user.role === 'admin' && <button role="menuitem" onClick={() => go('/admin')}><Icon name="sliders" size={18} /> Administração</button>}
          <button role="menuitem" onClick={() => go('/configuracoes')}><Icon name="settings" size={18} /> Configurações</button>
          <button role="menuitem" onClick={() => go('/ajuda')}><Icon name="help" size={18} /> Ajuda e Suporte</button>
          <hr />
          <button role="menuitem" onClick={async () => { setOpen(false); if (await logout()) nav('/entrar'); }}><Icon name="logout" size={18} /> Sair</button>
        </div>
      )}
    </div>
  );
}

function SearchBox() {
  const nav = useNavigate();
  const [q, setQ] = useState('');
  return (
    <form className="searchbox" role="search" onSubmit={(e) => { e.preventDefault(); nav(`/buscar?q=${encodeURIComponent(q)}`); }}>
      <Icon name="search" size={18} />
      <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar no TelaPlay+..." aria-label="Buscar títulos" />
    </form>
  );
}

function Toasts() {
  const { toasts } = useApp();
  return (
    <div className="toasts" role="status" aria-live="polite">
      {toasts.map((t) => <div key={t.id} className={`toast toast--${t.kind}`}><Icon name={t.kind === 'success' ? 'check' : 'info'} size={16} />{t.msg}</div>)}
    </div>
  );
}

export default function Layout() {
  const mobile = useIsMobile();
  const { prefs } = useApp();
  const loc = useLocation();
  useEffect(() => { window.scrollTo(0, 0); }, [loc.pathname]);

  if (mobile) {
    return (
      <div className="app app--mobile">
        <header className="m-header">
          <Link to="/" aria-label="TelaPlay+ — Início"><Logo className="logo--header" /></Link>
          <div className="m-header__actions">
            <Link to="/buscar" className="icon-btn icon-btn--plain" aria-label="Buscar"><Icon name="search" /></Link>
            <Notifications />
            <ProfileMenu />
          </div>
        </header>
        <main className="main page-enter" key={loc.pathname}><Outlet /></main>
        <nav className="bottom-nav" aria-label="Navegação principal">
          {BOTTOM.map((l) => (
            <NavLink key={l.to} to={l.to} end={l.end} className="bottom-link"><Icon name={l.icon} /><span>{l.label}</span></NavLink>
          ))}
        </nav>
        <HelpPanel /><Toasts />
      </div>
    );
  }
  return (
    <div className={`app app--desktop ${prefs.sidebarCollapsed ? 'sb-collapsed' : ''}`}>
      <Sidebar />
      <div className="content">
        <header className="topbar">
          <SearchBox />
          <Notifications />
          <ProfileMenu />
        </header>
        <main className="main page-enter" key={loc.pathname}><Outlet /></main>
      </div>
      <HelpPanel /><Toasts />
    </div>
  );
}

export { Toasts };
