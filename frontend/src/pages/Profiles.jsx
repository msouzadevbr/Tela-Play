import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import Icon from '../components/Icon.jsx';
import { Logo, Avatar } from '../components/Layout.jsx';
import { useApp } from '../context/AppContext.jsx';
import { AVATAR_COLORS } from '../services/api.js';
import { RATING_ORDER } from '../data/catalog.js';

export function ProfileEditor({ initial, onClose }) {
  const { saveProfile, removeProfile, profiles, toast } = useApp();
  const [p, setP] = useState(initial || { name: '', color: AVATAR_COLORS[profiles.length % AVATAR_COLORS.length], kids: false, maxRating: '18', autoplay: true });
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const save = async (e) => {
    e.preventDefault(); setBusy(true);
    try { await saveProfile({ ...p, maxRating: p.kids ? 'L' : p.maxRating }); toast('Perfil salvo', 'success'); onClose(); } catch (x) { setErr(x.userMessage || 'Erro ao salvar.'); setBusy(false); }
  };
  return (
    <div className="modal" role="dialog" aria-modal="true" aria-label={initial ? 'Editar perfil' : 'Novo perfil'}>
      <div className="modal__backdrop" onClick={onClose} />
      <form className="modal__card form" onSubmit={save}>
        <header className="modal__head"><h2>{initial ? 'Editar perfil' : 'Novo perfil'}</h2>
          <button type="button" className="icon-btn icon-btn--plain" aria-label="Fechar" onClick={onClose}><Icon name="x" /></button></header>
        <div className="profile-edit__preview"><Avatar profile={{ ...p, name: p.name || '?' }} size={88} /></div>
        <label className="field"><span>Nome</span><input value={p.name} maxLength={20} onChange={(e) => setP({ ...p, name: e.target.value })} required autoFocus /></label>
        <fieldset className="field"><legend>Cor do avatar</legend>
          <div className="swatches">{AVATAR_COLORS.map((c) => (
            <button type="button" key={c} className={`swatch ${p.color === c ? 'is-on' : ''}`} style={{ background: c }} aria-label={`Cor ${c}`} aria-pressed={p.color === c} onClick={() => setP({ ...p, color: c })} />
          ))}</div>
        </fieldset>
        <label className="switch-row"><span><strong>Perfil infantil</strong><small>Mostra apenas conteúdo com classificação Livre.</small></span>
          <input type="checkbox" className="switch" checked={p.kids} onChange={(e) => setP({ ...p, kids: e.target.checked })} /></label>
        {!p.kids && (
          <label className="field"><span>Classificação máxima</span>
            <select value={p.maxRating} onChange={(e) => setP({ ...p, maxRating: e.target.value })}>
              {RATING_ORDER.map((r) => <option key={r} value={r}>{r === 'L' ? 'Livre' : `Até ${r} anos`}</option>)}
            </select>
          </label>
        )}
        <label className="switch-row"><span><strong>Reprodução automática</strong><small>Começar o vídeo assim que o player abrir.</small></span>
          <input type="checkbox" className="switch" checked={p.autoplay} onChange={(e) => setP({ ...p, autoplay: e.target.checked })} /></label>
        {err && <p className="form__error" role="alert">{err}</p>}
        <div className="modal__actions">
          {initial && profiles.length > 1 && (
            <button type="button" className="btn btn--danger-ghost" onClick={async () => {
              if (confirm(`Excluir o perfil "${initial.name}"? A lista e o histórico dele serão apagados.`)) { try { await removeProfile(initial.id); toast('Perfil excluído'); onClose(); } catch (x) { setErr(x.userMessage || 'Erro ao excluir.'); } }
            }}><Icon name="trash" size={18} /> Excluir</button>
          )}
          <span className="spacer" />
          <button type="button" className="btn btn--ghost" onClick={onClose}>Cancelar</button>
          <button className="btn btn--primary" disabled={busy}>{busy ? 'Salvando…' : 'Salvar'}</button>
        </div>
      </form>
    </div>
  );
}

export default function Profiles() {
  const { profiles, selectProfile } = useApp();
  const nav = useNavigate();
  const [manage, setManage] = useState(false);
  const [editing, setEditing] = useState(null);
  return (
    <div className="profiles">
      <Logo className="profiles__logo" />
      <h1>{manage ? 'Gerenciar perfis' : 'Quem está assistindo?'}</h1>
      <ul className="profiles__grid">
        {profiles.map((p) => (
          <li key={p.id}>
            <button className="profile-tile" onClick={() => (manage ? setEditing(p) : (selectProfile(p.id), nav('/')))}>
              <span className="profile-tile__avatar"><Avatar profile={p} size={112} />{manage && <span className="profile-tile__edit"><Icon name="edit" /></span>}</span>
              <span className="profile-tile__name">{p.name}</span>
              {p.kids && <span className="chip chip--small">Infantil</span>}
            </button>
          </li>
        ))}
        {profiles.length < 5 && (
          <li><button className="profile-tile" onClick={() => setEditing('new')}>
            <span className="profile-tile__add"><Icon name="plus" size={40} /></span><span className="profile-tile__name">Adicionar perfil</span>
          </button></li>
        )}
      </ul>
      <button className="btn btn--ghost" onClick={() => setManage(!manage)}>{manage ? 'Concluído' : 'Gerenciar perfis'}</button>
      {editing && <ProfileEditor initial={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />}
    </div>
  );
}
