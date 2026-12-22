import { useParams, useNavigate, Link } from 'react-router-dom';
import Icon from '../components/Icon.jsx';
import Row from '../components/Row.jsx';
import { WideCard, Img, Rating } from '../components/Cards.jsx';
import { useApp } from '../context/AppContext.jsx';
import { formatDuration, formatTime } from '../data/catalog.js';
import { Empty, Loading, LoadError } from '../components/Feedback.jsx';
import { catalog } from '../services/api.js';
import { useApi } from '../hooks/useApi.js';

export default function Details() {
  const { id } = useParams();
  const nav = useNavigate();
  const { inList, toggleList, progress, profile, catalogVersion } = useApp();
  const deps = [id, profile.id, profile.maxRating, catalogVersion];
  const found = useApi((s) => catalog.get(id, s), deps);
  const similar = useApi((s) => catalog.similar(id, s).catch(() => []), deps).data || [];
  const item = found.data;
  if (found.error) {
    const blocked = found.error.code === 'CLASSIFICACAO_BLOQUEADA';
    if (!blocked && found.error.status !== 404) return <div className="page"><LoadError error={found.error} onRetry={found.reload} /></div>;
    return <div className="page"><Empty icon={blocked ? 'lock' : 'info'} title={blocked ? 'Título indisponível neste perfil' : 'Título não encontrado'}
      action={<Link className="btn btn--ghost" to="/">Voltar ao início</Link>}>{blocked && `A classificação deste título está acima do limite do perfil ${profile.name} ou não foi informada pela lista.`}</Empty></div>;
  }
  if (!item || item.id !== id) return <Loading />;
  const prog = progress[item.id];
  const resumable = prog && !prog.finished && prog.pct > 0.01;
  const on = inList(item.id);
  const Info = ({ label, value }) => value ? <div className="info-item"><dt>{label}</dt><dd>{value}</dd></div> : null;

  return (
    <div className="page page--details">
      <section className="details-hero">
        <img className="details-hero__bg" src={item.image || undefined} alt="" aria-hidden="true" />
        <div className="hero__shade" />
        <button className="round-btn details-hero__back" aria-label="Voltar" onClick={() => nav(-1)}><Icon name="arrowLeft" /></button>
        <div className="details-hero__content">
          <Img src={item.image} alt={item.title} className={`details-poster ${item.type === 'canal' ? 'img--logo' : ''}`} />
          <div>
            <h1 className="hero__title">{item.title}</h1>
            <p className="hero__meta"><Rating value={item.rating} />{item.year && <span>{item.year}</span>}{item.duration && <span>{formatDuration(item.duration)}</span>}{item.genres.length > 0 && <span>{item.genres.join(' • ')}</span>}{item.quality.length > 0 && <span className="chip">{item.quality.join(' / ')}</span>}</p>
            {item.synopsis && <p className="details-synopsis">{item.synopsis}</p>}
            <div className="hero__actions">
              <button className="btn btn--primary" onClick={() => nav(`/assistir/${item.id}`)}><Icon name="play" size={18} /> {resumable ? `Continuar de ${formatTime(prog.position)}` : 'Assistir'}</button>
              {resumable && <button className="btn btn--ghost" onClick={() => nav(`/assistir/${item.id}?inicio=1`)}><Icon name="restart" size={18} /> Do início</button>}
              <button className="btn btn--ghost" onClick={() => toggleList(item)} aria-pressed={on}><Icon name={on ? 'check' : 'plus'} size={18} /> {on ? 'Na Minha Lista' : 'Minha Lista'}</button>
            </div>
            {resumable && <div className="progress progress--inline" aria-label={`${Math.round(prog.pct * 100)}% assistido`}><div style={{ width: `${prog.pct * 100}%` }} /></div>}
          </div>
        </div>
      </section>
      <div className="sections">
        <dl className="info-grid">
          <Info label="Tipo" value={{ canal: 'Canal ao vivo', filme: 'Filme', serie: 'Série', curta: 'Curta' }[item.type]} />
          <Info label="Episódio" value={item.episode !== null && `Temporada ${item.season}, episódio ${item.episode}`} />
          <Info label="Categoria" value={item.genres.join(', ')} />
          <Info label="Direção" value={item.director.join(', ')} />
          <Info label="Elenco (vozes/atores)" value={item.cast.join(', ')} />
          <Info label="Produção" value={item.producer} />
          <Info label="Áudio" value={item.audio.join(', ')} />
          <Info label="Legendas" value={item.subtitles.length ? item.subtitles.map((s) => s.label || s).join(', ') : item.license && 'Não disponíveis'} />
          <Info label="Classificação" value={item.rating ? `${item.rating === 'L' ? 'Livre' : item.rating + ' anos'}${item.ratingSuggested ? ' (sugerida)' : ''}` : 'Não informada na lista'} />
          <Info label="Licença" value={item.license} />
        </dl>
        {similar.length > 0 && <Row title="Conteúdos semelhantes">{similar.map((it) => <WideCard key={it.id} item={it} />)}</Row>}
      </div>
    </div>
  );
}
