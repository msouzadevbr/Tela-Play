import { useEffect, useMemo, useState } from 'react';
import Icon from '../components/Icon.jsx';
import { FaqItem, SupportForm } from '../components/HelpPanel.jsx';
import { useApp } from '../context/AppContext.jsx';
import { FAQ, HELP_CATEGORIES } from '../data/help.js';
import { support } from '../services/api.js';
import { Empty } from '../components/Feedback.jsx';

const norm = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

export default function Help() {
  const { profile, attempt } = useApp();
  const [q, setQ] = useState('');
  const [cat, setCat] = useState('');
  const [tab, setTab] = useState('faq');
  const [requests, setRequests] = useState([]);
  const loadRequests = () => attempt(async () => setRequests(await support.requests(profile.id)));
  useEffect(() => { loadRequests(); }, [profile.id, tab]);

  const list = useMemo(() => FAQ.filter((f) => (!cat || f.cat === cat) && (!q.trim() || norm(f.q + ' ' + f.a.join(' ')).includes(norm(q)))), [q, cat]);

  return (
    <div className="page page--help">
      <section className="help-hero">
        <h1>Ajuda e Suporte</h1>
        <p className="muted">Como podemos ajudar?</p>
        <form className="search-hero" role="search" onSubmit={(e) => { e.preventDefault(); setTab('faq'); }}>
          <Icon name="search" /><input value={q} onChange={(e) => { setQ(e.target.value); setTab('faq'); }} placeholder="Descreva sua dúvida" aria-label="Pesquisar na ajuda" />
        </form>
      </section>
      <div className="seg seg--tabs" role="tablist">
        {[['faq', 'Perguntas frequentes'], ['contato', 'Falar com o suporte'], ['solicitacoes', `Minhas solicitações (${requests.length})`]].map(([k, v]) => (
          <button key={k} role="tab" aria-selected={tab === k} className={tab === k ? 'is-on' : ''} onClick={() => setTab(k)}>{v}</button>
        ))}
      </div>

      {tab === 'faq' && (
        <>
          <div className="help-cats">
            <button className={`help-cat ${!cat ? 'is-on' : ''}`} onClick={() => setCat('')}><Icon name="grid" /> Todas</button>
            {HELP_CATEGORIES.map((c) => <button key={c.id} className={`help-cat ${cat === c.id ? 'is-on' : ''}`} onClick={() => setCat(c.id)}><Icon name={c.icon} /> {c.label}</button>)}
          </div>
          <div className="faq-list">
            {list.length ? list.map((f) => <FaqItem key={f.id} item={f} />) :
              <Empty icon="search" title="Nada encontrado" action={<button className="btn btn--ghost" onClick={() => setTab('contato')}>Falar com o suporte</button>}>Tente outras palavras ou fale com a equipe.</Empty>}
          </div>
          <div className="notice"><Icon name="chat" /><div><strong>Assistente de suporte</strong><p>O assistente com respostas automáticas chega na próxima fase, conectado a esta base de perguntas. Enquanto isso, use a busca acima ou fale com o suporte.</p></div></div>
        </>
      )}
      {tab === 'contato' && <div className="narrow"><SupportForm context="central de ajuda" onDone={loadRequests} /></div>}
      {tab === 'solicitacoes' && (
        requests.length ? (
          <ul className="requests">{requests.map((r) => (
            <li key={r.protocol}><div><strong>{r.subject}</strong><span className="muted small">{r.category} · {new Date(r.at).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}</span></div>
              <span className="chip">#{r.protocol}</span></li>
          ))}</ul>
        ) : <Empty icon="mail" title="Nenhuma solicitação">As solicitações enviadas por este perfil aparecem aqui com o número de protocolo. O acompanhamento de status depende do sistema de chamados (próxima fase).</Empty>
      )}
    </div>
  );
}
