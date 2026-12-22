import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import Icon from './Icon.jsx';
import { useApp } from '../context/AppContext.jsx';
import { FAQ, CONTEXT_HELP, HELP_CATEGORIES } from '../data/help.js';
import { support, SUPPORT_EMAIL } from '../services/api.js';

export function FaqItem({ item, defaultOpen }) {
  const [open, setOpen] = useState(!!defaultOpen);
  return (
    <div className={`faq ${open ? 'is-open' : ''}`}>
      <button className="faq__q" aria-expanded={open} onClick={() => setOpen(!open)}>
        {item.q}<Icon name="chevronDown" size={18} />
      </button>
      {open && <ol className="faq__a">{item.a.map((s, i) => <li key={i}>{s}</li>)}</ol>}
    </div>
  );
}

export function SupportForm({ context = 'geral', defaultCategory = 'outros', onDone }) {
  const { user, profile } = useApp();
  const [f, setF] = useState({ category: defaultCategory, subject: '', description: '', email: user?.email || '' });
  const [sent, setSent] = useState(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  const submit = async (e) => {
    e.preventDefault();
    if (!f.subject.trim() || f.description.trim().length < 10) { setErr('Preencha o assunto e descreva o problema (mínimo de 10 caracteres).'); return; }
    if (!SUPPORT_EMAIL) { setErr('O canal de atendimento ainda não foi configurado nesta instalação (VITE_SUPPORT_EMAIL).'); return; }
    const cat = HELP_CATEGORIES.find((c) => c.id === f.category)?.label;
    setErr(''); setBusy(true);
    try {
      const req = await support.create(profile.id, { category: cat, subject: f.subject, description: f.description, email: f.email, context });
      window.location.href = support.buildMailto({ ...req, user: { email: f.email } });
      setSent(req.protocol); onDone?.(req.protocol);
    } catch (x) { setErr(x.userMessage || 'Não foi possível registrar a solicitação.'); } finally { setBusy(false); }
  };

  if (sent) return (
    <div className="notice notice--success">
      <Icon name="check" /><div><strong>Solicitação preparada</strong>
        <p>Protocolo <b>{sent}</b>. Seu aplicativo de e-mail foi aberto com a mensagem preenchida — confirme o envio por lá. Guarde o protocolo para acompanhar o atendimento.</p></div>
    </div>
  );
  return (
    <form className="form" onSubmit={submit} noValidate>
      {!SUPPORT_EMAIL && <p className="notice notice--warn"><Icon name="info" size={18} />Atendimento humano ainda não configurado. O formulário fica disponível assim que o e-mail de suporte for definido.</p>}
      <label className="field"><span>Categoria</span>
        <select value={f.category} onChange={set('category')}>{HELP_CATEGORIES.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}</select>
      </label>
      <label className="field"><span>E-mail para retorno</span><input type="email" value={f.email} onChange={set('email')} required /></label>
      <label className="field"><span>Assunto</span><input value={f.subject} onChange={set('subject')} maxLength={120} required /></label>
      <label className="field"><span>Descrição</span><textarea rows={4} value={f.description} onChange={set('description')} required /></label>
      {err && <p className="form__error" role="alert">{err}</p>}
      <button className="btn btn--primary" type="submit" disabled={busy}><Icon name="mail" size={18} /> Enviar solicitação</button>
    </form>
  );
}

// Painel lateral de ajuda contextual. `embedded` = renderizado dentro do player (funciona em tela cheia).
export default function HelpPanel({ embedded, onClose }) {
  const { help, setHelp } = useApp();
  const nav = useNavigate();
  const [mode, setMode] = useState('faq');
  if (!help && !embedded) return null;
  const ctx = (embedded ? 'player' : help?.context) || 'player';
  const conf = CONTEXT_HELP[ctx] || { title: 'Ajuda', ids: FAQ.slice(0, 5).map((x) => x.id) };
  const items = conf.ids.map((id) => FAQ.find((f) => f.id === id)).filter(Boolean);
  const close = () => { setMode('faq'); embedded ? onClose?.() : setHelp(null); };

  return (
    <div className={`help-panel ${embedded ? 'help-panel--embedded' : ''}`} role="dialog" aria-label={conf.title}>
      {!embedded && <div className="help-panel__backdrop" onClick={close} />}
      <div className="help-panel__sheet">
        <header className="help-panel__head">
          {mode === 'form' ? <button className="icon-btn icon-btn--plain" aria-label="Voltar" onClick={() => setMode('faq')}><Icon name="arrowLeft" /></button> : <Icon name="help" />}
          <h2>{mode === 'form' ? 'Falar com o suporte' : conf.title}</h2>
          <button className="icon-btn icon-btn--plain" aria-label="Fechar ajuda" onClick={close}><Icon name="x" /></button>
        </header>
        <div className="help-panel__body">
          {mode === 'faq' ? (
            <>
              {embedded && <p className="muted small">O vídeo foi pausado e continua do mesmo ponto quando você fechar.</p>}
              {items.map((it, i) => <FaqItem key={it.id} item={it} defaultOpen={i === 0} />)}
              <div className="help-panel__actions">
                <button className="btn btn--ghost" onClick={() => setMode('form')}><Icon name="chat" size={18} /> Não resolveu? Falar com o suporte</button>
                {!embedded && <button className="btn btn--text" onClick={() => { close(); nav('/ajuda'); }}>Abrir Central de Ajuda <Icon name="chevronRight" size={16} /></button>}
              </div>
            </>
          ) : <SupportForm context={ctx} defaultCategory={ctx === 'player' ? 'reproducao' : ctx === 'aovivo' ? 'aovivo' : 'outros'} />}
        </div>
      </div>
    </div>
  );
}
