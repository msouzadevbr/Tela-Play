import { useEffect, useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import Icon from '../components/Icon.jsx';
import { Logo } from '../components/Layout.jsx';
import { useApp } from '../context/AppContext.jsx';
import { FaqItem } from '../components/HelpPanel.jsx';
import { FAQ, CONTEXT_HELP } from '../data/help.js';
import { auth } from '../services/api.js';

// O cadastro aberto é uma opção do administrador; por padrão, só ele cria as contas. null = ainda não se sabe.
function useRegistration() {
  const [open, setOpen] = useState(null);
  useEffect(() => { auth.options().then((o) => setOpen(o.registration), () => setOpen(false)); }, []);
  return open;
}

function AuthShell({ title, subtitle, children, footer }) {
  const [help, setHelp] = useState(false);
  return (
    <div className="auth">
      <div className="auth__bg" aria-hidden="true" />
      <div className="auth__card">
        <Logo className="auth__logo" />
        <h1>{title}</h1>
        {subtitle && <p className="muted">{subtitle}</p>}
        {children}
        {footer && <div className="auth__footer">{footer}</div>}
        <button className="btn btn--text auth__help" onClick={() => setHelp(!help)} aria-expanded={help}><Icon name="help" size={16} /> Precisa de ajuda para entrar?</button>
        {help && <div className="auth__faq">{CONTEXT_HELP.login.ids.map((id) => <FaqItem key={id} item={FAQ.find((f) => f.id === id)} />)}</div>}
      </div>
    </div>
  );
}

function Password({ value, onChange, autoComplete, label = 'Senha' }) {
  const [show, setShow] = useState(false);
  return (
    <label className="field"><span>{label}</span>
      <div className="field__pw">
        <input type={show ? 'text' : 'password'} value={value} onChange={onChange} autoComplete={autoComplete} required minLength={8} />
        <button type="button" className="link" onClick={() => setShow(!show)} aria-label={show ? 'Ocultar senha' : 'Mostrar senha'}>{show ? 'Ocultar' : 'Mostrar'}</button>
      </div>
    </label>
  );
}

export function Login() {
  const { login } = useApp();
  const nav = useNavigate();
  const [f, setF] = useState({ login: '', password: '' });
  const registration = useRegistration();
  const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  const submit = async (e) => {
    e.preventDefault(); setErr(''); setBusy(true);
    try { await login(f); nav('/perfis'); } catch (x) { setErr(x.userMessage || 'Não foi possível entrar. Tente novamente.'); } finally { setBusy(false); }
  };
  return (
    <AuthShell title="Entrar" subtitle="Bem-vindo de volta ao TelaPlay+."
      footer={registration && <>Novo por aqui? <Link to="/cadastro">Criar conta</Link></>}>
      <form className="form" onSubmit={submit}>
        <label className="field"><span>Usuário ou e-mail</span><input autoComplete="username" autoCapitalize="none" spellCheck={false} value={f.login} onChange={(e) => setF({ ...f, login: e.target.value })} required /></label>
        <Password value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} autoComplete="current-password" />
        <Link className="link small" to="/recuperar-senha">Esqueci minha senha</Link>
        {err && <p className="form__error" role="alert">{err}</p>}
        <button className="btn btn--primary btn--block" disabled={busy}>{busy ? 'Entrando…' : 'Entrar'}</button>
      </form>
    </AuthShell>
  );
}

export function Register() {
  const { register } = useApp();
  const nav = useNavigate();
  const [f, setF] = useState({ name: '', username: '', email: '', password: '', confirm: '' });
  const registration = useRegistration();
  const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const submit = async (e) => {
    e.preventDefault(); setErr('');
    if (f.password !== f.confirm) { setErr('As senhas não coincidem.'); return; }
    setBusy(true);
    try { await register(f); nav('/perfis'); } catch (x) { setErr(x.userMessage || 'Não foi possível criar a conta.'); } finally { setBusy(false); }
  };
  if (registration === null) return null;
  if (!registration) return <Navigate to="/entrar" replace />;
  return (
    <AuthShell title="Criar conta" footer={<>Já tem conta? <Link to="/entrar">Entrar</Link></>}>
      <form className="form" onSubmit={submit}>
        <label className="field"><span>Nome</span><input autoComplete="name" value={f.name} onChange={set('name')} required /></label>
        <label className="field"><span>Usuário</span><input autoComplete="username" autoCapitalize="none" minLength={3} maxLength={40} value={f.username} onChange={set('username')} required /></label>
        <label className="field"><span>E-mail</span><input type="email" autoComplete="email" value={f.email} onChange={set('email')} required /></label>
        <Password value={f.password} onChange={set('password')} autoComplete="new-password" label="Senha (mín. 8 caracteres)" />
        <Password value={f.confirm} onChange={set('confirm')} autoComplete="new-password" label="Confirmar senha" />
        {err && <p className="form__error" role="alert">{err}</p>}
        <button className="btn btn--primary btn--block" disabled={busy}>{busy ? 'Criando…' : 'Criar conta'}</button>
        <p className="muted small">Sua Minha Lista, seu progresso e seus perfis ficam salvos na conta e acompanham você em qualquer aparelho.</p>
      </form>
    </AuthShell>
  );
}

export function Recover() {
  return (
    <AuthShell title="Recuperar senha" footer={<Link to="/entrar"><Icon name="arrowLeft" size={14} /> Voltar para o login</Link>}>
      <div className="notice notice--warn">
        <Icon name="info" />
        <div><strong>Recuperação por e-mail ainda não disponível</strong>
          <p>O envio do link de redefinição depende de um serviço de envio de e-mail, que ainda não foi configurado. Enquanto isso, peça uma senha nova ao administrador: ele a define na hora.</p></div>
      </div>
    </AuthShell>
  );
}
