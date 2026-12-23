import { useMemo, useState } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import Icon from '../components/Icon.jsx';
import Row from '../components/Row.jsx';
import { WideCard, Img, Rating } from '../components/Cards.jsx';
import { useApp } from '../context/AppContext.jsx';
import { episodeLabel, formatDuration, formatTime, seasonLabel, seriesSize } from '../data/catalog.js';
import { Empty, Loading, LoadError, LoadMore } from '../components/Feedback.jsx';
import { catalog } from '../services/api.js';
import { useApi, usePaged } from '../hooks/useApi.js';

// Temporadas e episódios de uma série, com o ponto em que o perfil parou em cada um.
function Episodes({ series, current, deps }) {
  const { progress } = useApp();
  const seasons = useApi((s) => catalog.seasons(series.id, s), deps);
  const [picked, setPicked] = useState(undefined);
  const all = seasons.data || [];
  const has = (n) => n !== undefined && all.some((x) => x.season === n);
  const season = has(picked) ? picked : has(current?.season) ? current.season : all[0]?.season;
  const ready = season !== undefined;
  const list = usePaged((page, s) => (ready ? catalog.episodes(series.id, { season: season ?? 'sem', page }, s) : { data: [], meta: { total: 0, pages: 0 } }), [...deps, season]);
  const error = seasons.error || list.error;
  if (error) return <LoadError error={error} onRetry={() => { seasons.reload(); list.reload(); }} />;
  if (!seasons.data || !list.ready) return <Loading label="Carregando episódios" />;
  if (!all.length) return <Empty icon="tv" title="Nenhum episódio disponível">Os episódios aparecem aqui assim que entrarem no catálogo.</Empty>;
  return (
    <section className="episodes" aria-label="Episódios">
      <header className="row__head"><h2 className="section-title">Episódios</h2>
        {all.length > 1 ? (
          <label className="select-inline"><span className="sr-only">Temporada</span>
            <select value={season ?? 'sem'} onChange={(e) => setPicked(e.target.value === 'sem' ? null : Number(e.target.value))}>
              {all.map((x) => <option key={x.season ?? 'sem'} value={x.season ?? 'sem'}>{x.season === null ? 'Sem temporada' : seasonLabel(x.season)} ({x.episodes})</option>)}
            </select></label>
        ) : season !== null && <span className="muted small">{seasonLabel(season)}</span>}
      </header>
      <ul className="history-list" aria-busy={list.loading}>
        {list.items.map((ep) => {
          const p = progress[ep.id];
          return (
            <li key={ep.id}>
              <Link to={`/assistir/${ep.id}`} className="history-list__main">
                {ep.image ? <img src={ep.image} alt="" loading="lazy" /> : <span className="history-list__noimg"><Icon name="play" /></span>}
                <div>
                  <strong>{ep.episode === null ? ep.title : `${ep.episode}. ${ep.episodeTitle || `Episódio ${ep.episode}`}`}</strong>
                  <span className="muted small">{[ep.duration && formatDuration(ep.duration), p && (p.finished ? 'Assistido' : `Parou em ${formatTime(p.position)}`)].filter(Boolean).join(' · ')}</span>
                  {p && <div className="progress progress--inline"><div style={{ width: `${Math.min(100, p.pct * 100)}%` }} /></div>}
                </div>
              </Link>
            </li>
          );
        })}
      </ul>
      <LoadMore list={list} />
    </section>
  );
}

// O que o botão principal de uma série toca: o episódio em andamento, o seguinte ao último assistido ou o primeiro.
function useStart(id, isSeries, last, deps) {
  return useApi(async (s) => {
    if (!isSeries) return null;
    if (last && !last.finished) return last.item;
    const next = last && await catalog.next(last.id, s).catch(() => null);
    return next || (await catalog.episodes(id, { limit: 1 }, s)).data[0] || null;
  }, [...deps, isSeries, last?.id, last?.finished]).data;
}

export default function Details() {
  const { id } = useParams();
  const nav = useNavigate();
  const { inList, toggleList, progress, profile, catalogVersion } = useApp();
  const deps = [id, profile.id, profile.maxRating, catalogVersion];
  const found = useApi((s) => catalog.get(id, s), deps);
  const similar = useApi((s) => catalog.similar(id, s).catch(() => []), deps).data || [];
  const item = found.data;
  const isSeries = item?.kind === 'series';
  const last = useMemo(() => Object.values(progress).filter((p) => p.item.seriesId === id).sort((a, b) => b.updatedAt - a.updatedAt)[0], [progress, id]);
  const start = useStart(id, isSeries, last, deps);
  if (found.error) {
    const blocked = found.error.code === 'CLASSIFICACAO_BLOQUEADA';
    if (!blocked && found.error.status !== 404) return <div className="page"><LoadError error={found.error} onRetry={found.reload} /></div>;
    return <div className="page"><Empty icon={blocked ? 'lock' : 'info'} title={blocked ? 'Título indisponível neste perfil' : 'Título não encontrado'}
      action={<Link className="btn btn--ghost" to="/">Voltar ao início</Link>}>{blocked && `A classificação deste título está acima do limite do perfil ${profile.name} ou não foi informada.`}</Empty></div>;
  }
  if (!item || item.id !== id) return <Loading />;
  const target = isSeries ? start : item; // o que toca ao apertar o botão
  const prog = target && progress[target.id];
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
            <p className="hero__meta"><Rating value={item.rating} />{item.year && <span>{item.year}</span>}{item.duration && <span>{formatDuration(item.duration)}</span>}{seriesSize(item) && <span>{seriesSize(item)}</span>}{item.genres.length > 0 && <span>{item.genres.join(' • ')}</span>}{item.quality.length > 0 && <span className="chip">{item.quality.join(' / ')}</span>}</p>
            {item.synopsis && <p className="details-synopsis">{item.synopsis}</p>}
            <div className="hero__actions">
              <button className="btn btn--primary" disabled={!target} onClick={() => nav(`/assistir/${target.id}`)}><Icon name="play" size={18} /> {resumable ? `Continuar ${isSeries ? `${episodeLabel(target)} ` : ''}de ${formatTime(prog.position)}` : `Assistir${isSeries && target ? ` ${episodeLabel(target)}` : ''}`}</button>
              {resumable && <button className="btn btn--ghost" onClick={() => nav(`/assistir/${target.id}?inicio=1`)}><Icon name="restart" size={18} /> Do início</button>}
              {item.seriesId && <Link className="btn btn--ghost" to={`/titulo/${item.seriesId}`}><Icon name="tv" size={18} /> Ver série</Link>}
              <button className="btn btn--ghost" onClick={() => toggleList(item)} aria-pressed={on}><Icon name={on ? 'check' : 'plus'} size={18} /> {on ? 'Na Minha Lista' : 'Minha Lista'}</button>
            </div>
            {resumable && <div className="progress progress--inline" aria-label={`${Math.round(prog.pct * 100)}% assistido`}><div style={{ width: `${prog.pct * 100}%` }} /></div>}
          </div>
        </div>
      </section>
      <div className="sections">
        {isSeries && <Episodes key={item.id} series={item} current={start} deps={deps} />}
        <dl className="info-grid">
          <Info label="Tipo" value={{ canal: 'Canal ao vivo', filme: 'Filme', serie: 'Série', curta: 'Curta' }[item.type]} />
          <Info label="Episódio" value={item.kind === 'episode' && [item.season !== null && seasonLabel(item.season), item.episode !== null && `episódio ${item.episode}`].filter(Boolean).join(', ')} />
          <Info label="Categoria" value={item.genres.join(', ')} />
          <Info label="Direção" value={item.director.join(', ')} />
          <Info label="Elenco (vozes/atores)" value={item.cast.join(', ')} />
          <Info label="Produção" value={item.producer} />
          <Info label="Áudio" value={item.audio.join(', ')} />
          <Info label="Legendas" value={item.subtitles.length ? item.subtitles.map((s) => s.label || s).join(', ') : item.license && 'Não disponíveis'} />
          <Info label="Classificação" value={item.rating ? `${item.rating === 'L' ? 'Livre' : item.rating + ' anos'}${item.ratingSuggested ? ' (sugerida)' : ''}` : 'Não informada'} />
          <Info label="Licença" value={item.license} />
        </dl>
        {similar.length > 0 && <Row title="Conteúdos semelhantes">{similar.map((it) => <WideCard key={it.id} item={it} />)}</Row>}
      </div>
    </div>
  );
}
