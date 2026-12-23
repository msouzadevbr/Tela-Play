import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import Hero from '../components/Hero.jsx';
import Row from '../components/Row.jsx';
import Icon from '../components/Icon.jsx';
import { WideCard, PosterCard, ContinueCard } from '../components/Cards.jsx';
import { Empty, Loading, LoadError } from '../components/Feedback.jsx';
import { useApp } from '../context/AppContext.jsx';
import { catalog } from '../services/api.js';
import { categoryIcon } from '../data/catalog.js';
import { useApi } from '../hooks/useApi.js';
import useIsMobile from '../hooks/useIsMobile.js';

export function useContinue() {
  const { progress } = useApp();
  return useMemo(() => Object.values(progress)
    .filter((p) => !p.hidden && !p.finished && p.pct > 0.01)
    .sort((a, b) => b.updatedAt - a.updatedAt)
    // De cada série, só o episódio mais recente.
    .filter((p, i, all) => !p.item.seriesId || all.findIndex((x) => x.item.seriesId === p.item.seriesId) === i)
    .map((p) => ({ item: p.item, prog: p })), [progress]);
}

export function useCategories() {
  const { profile, catalogVersion } = useApp();
  return useApi((s) => catalog.categories(undefined, s), [profile.id, profile.maxRating, catalogVersion]);
}

export function CategoryChips({ mobile, categories, limit }) {
  const all = categories.filter((c) => c.count > 0);
  const cats = limit ? all.slice(0, limit) : all;
  return (
    <div className={mobile ? 'cat-grid cat-grid--mobile' : 'cat-grid'}>
      {cats.map((c) => (
        <Link key={c.id} to={`/categoria/${encodeURIComponent(c.id)}`} className="cat-chip" title={c.label}><Icon name={categoryIcon(c)} /><span>{c.label}</span></Link>
      ))}
      {!mobile && limit && <Link to="/categorias" className="cat-chip cat-chip--outline"><Icon name="plus" /><span>Ver todas</span></Link>}
    </div>
  );
}

export default function Home() {
  const { profile, user, catalogVersion } = useApp();
  const mobile = useIsMobile();
  const cont = useContinue();
  const home = useApi((s) => catalog.home(s), [profile.id, profile.maxRating, catalogVersion]);
  const cats = useCategories();

  if (home.error) return <div className="page"><LoadError error={home.error} onRetry={home.reload} /></div>;
  if (!home.data) return <Loading />;
  const { hero, featured, because, recent, channels, films, series, cars, shorts } = home.data;

  if (!recent.length) {
    const limited = profile.maxRating !== '18';
    return (
      <div className="page">
        <Empty icon="tv" title={limited ? 'Nada para este perfil ainda' : 'O catálogo ainda está vazio'}
          action={user.role === 'admin' && !limited && <Link className="btn btn--primary" to="/admin"><Icon name="plus" size={18} /> Configurar a fonte</Link>}>
          {limited ? 'Este perfil só mostra títulos com classificação indicativa informada e dentro do limite. Os demais aparecem apenas em perfis sem restrição.'
            : user.role === 'admin' ? 'Informe o link da fonte na Administração. Os títulos aparecem aqui, para todos os clientes, assim que o processamento terminar.' : 'Os filmes, séries e canais aparecem aqui assim que forem publicados. Você não precisa fazer nada.'}
        </Empty>
      </div>
    );
  }
  return (
    <div className="page page--home">
      <Hero items={hero} mobile={mobile} />
      <div className="sections">
        {cont.length > 0 && (
          <Row title="Continuar assistindo" to="/minha-lista?aba=historico" variant="continue">
            {cont.map(({ item, prog }) => <ContinueCard key={item.id} item={item} prog={prog} />)}
          </Row>
        )}
        {featured.length > 0 && (
          <Row title="Filmes em destaque" to="/categoria/filmes" variant="poster">
            {featured.map((it) => <PosterCard key={it.id} item={it} />)}
          </Row>
        )}
        {because && (
          <Row title={`Porque você assistiu ${because.seed.title}`}>
            {because.items.map((it) => <WideCard key={it.id} item={it} />)}
          </Row>
        )}
        <Row title="Adicionados recentemente">{recent.map((it) => <WideCard key={it.id} item={it} />)}</Row>
        {channels.length > 0 && <Row title="Ao Vivo" to="/ao-vivo">{channels.map((it) => <WideCard key={it.id} item={it} />)}</Row>}
        {films.length > 0 && <Row title="Filmes" to="/categoria/filmes" variant="poster">{films.map((it) => <PosterCard key={it.id} item={it} />)}</Row>}
        {series.length > 0 && <Row title="Séries" to="/categoria/series">{series.map((it) => <WideCard key={it.id} item={it} />)}</Row>}
        {cars.length > 0 && <Row title="Automóveis" to="/categoria/automoveis">{cars.map((it) => <WideCard key={it.id} item={it} />)}</Row>}
        {shorts.length > 0 && <Row title="Curtas" to="/categoria/curtas">{shorts.map((it) => <WideCard key={it.id} item={it} />)}</Row>}
        <section className="row">
          <header className="row__head"><h2 className="section-title">Categorias</h2>{mobile && <Link className="row__more" to="/categorias">Ver mais <Icon name="chevronRight" size={16} /></Link>}</header>
          <CategoryChips mobile={mobile} categories={cats.data || []} limit={mobile ? 12 : 11} />
        </section>
        {profile?.kids && <p className="muted small center">Perfil infantil: mostrando apenas títulos com classificação Livre.</p>}
      </div>
    </div>
  );
}
