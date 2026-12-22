import { useParams, useNavigate, Link } from 'react-router-dom';
import Icon from '../components/Icon.jsx';
import Row from '../components/Row.jsx';
import { WideCard, Img, Rating } from '../components/Cards.jsx';
import { useApp } from '../context/AppContext.jsx';
import { formatDuration, formatTime } from '../data/catalog.js';
import { Empty } from './Browse.jsx';

export default function Details() {
  const { id } = useParams();
  const nav = useNavigate();
  const { content, allContent, inList, toggleList, progress, profile } = useApp();
  const item = content.find((c) => c.id === id);
  if (!item) {
    const blocked = allContent.some((c) => c.id === id);
    return <div className="page"><Empty icon={blocked ? 'lock' : 'info'} title={blocked ? 'Título indisponível neste perfil' : 'Título não encontrado'}
      action={<Link className="btn btn--ghost" to="/">Voltar ao início</Link>}>{blocked && `A classificação deste título está acima do limite do perfil ${profile.name}.`}</Empty></div>;
  }
  const prog = progress[item.id];
  const resumable = prog && !prog.finished && prog.pct > 0.01;
  const similar = content.filter((c) => c.id !== item.id && c.genres.some((g) => item.genres.includes(g)));
  const on = inList(item.id);
  const Info = ({ label, value }) => value ? <div className="info-item"><dt>{label}</dt><dd>{value}</dd></div> : null;

  return (
    <div className="page page--details">
      <section className="details-hero">
        <img className="details-hero__bg" src={item.image} alt="" aria-hidden="true" />
        <div className="hero__shade" />
        <button className="round-btn details-hero__back" aria-label="Voltar" onClick={() => nav(-1)}><Icon name="arrowLeft" /></button>
        <div className="details-hero__content">
          <Img src={item.image} alt={item.title} className="details-poster" />
          <div>
            <h1 className="hero__title">{item.title}</h1>
            <p className="hero__meta"><Rating value={item.rating} /><span>{item.year}</span>{item.duration && <span>{formatDuration(item.duration)}</span>}<span>{item.genres.join(' • ')}</span><span className="chip">{item.quality.join(' / ')}</span></p>
            <p className="details-synopsis">{item.synopsis}</p>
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
          <Info label="Direção" value={item.director.join(', ')} />
          <Info label="Elenco (vozes/atores)" value={item.cast.join(', ')} />
          <Info label="Produção" value={item.producer} />
          <Info label="Áudio" value={item.audio.join(', ')} />
          <Info label="Legendas" value={item.subtitles.length ? item.subtitles.join(', ') : 'Não disponíveis'} />
          <Info label="Classificação" value={`${item.rating === 'L' ? 'Livre' : item.rating + ' anos'} (sugerida)`} />
          <Info label="Licença" value={item.license} />
        </dl>
        {similar.length > 0 && <Row title="Conteúdos semelhantes">{similar.map((it) => <WideCard key={it.id} item={it} />)}</Row>}
      </div>
    </div>
  );
}
