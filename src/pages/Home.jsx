import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import Hero from '../components/Hero.jsx';
import Row from '../components/Row.jsx';
import Icon from '../components/Icon.jsx';
import { WideCard, PosterCard, ContinueCard } from '../components/Cards.jsx';
import { useApp } from '../context/AppContext.jsx';
import { CATEGORIES } from '../data/catalog.js';
import useIsMobile from '../hooks/useIsMobile.js';

export function useContinue() {
  const { content, progress } = useApp();
  return useMemo(() => Object.entries(progress)
    .filter(([, p]) => !p.hidden && !p.finished && p.pct > 0.01)
    .sort((a, b) => b[1].updatedAt - a[1].updatedAt)
    .map(([id, p]) => ({ item: content.find((c) => c.id === id), prog: p }))
    .filter((x) => x.item), [content, progress]);
}

// "Porque você assistiu": usa somente o histórico real do perfil (gêneros em comum).
function useBecause() {
  const { content, progress } = useApp();
  return useMemo(() => {
    const last = Object.entries(progress).sort((a, b) => b[1].updatedAt - a[1].updatedAt)[0];
    const seed = last && content.find((c) => c.id === last[0]);
    if (!seed) return null;
    const items = content.filter((c) => c.id !== seed.id && c.genres.some((g) => seed.genres.includes(g)));
    return items.length ? { seed, items } : null;
  }, [content, progress]);
}

export function CategoryChips({ mobile }) {
  const { content } = useApp();
  const cats = CATEGORIES.filter((c) => content.some(c.match));
  return (
    <div className={mobile ? 'cat-grid cat-grid--mobile' : 'cat-grid'}>
      {cats.map((c) => (
        <Link key={c.id} to={`/categoria/${c.id}`} className="cat-chip"><Icon name={c.icon} /><span>{c.label}</span></Link>
      ))}
      {!mobile && <Link to="/categorias" className="cat-chip cat-chip--outline"><Icon name="plus" /><span>Ver todas</span></Link>}
    </div>
  );
}

export default function Home() {
  const { content, profile } = useApp();
  const mobile = useIsMobile();
  const cont = useContinue();
  const because = useBecause();
  const featured = content.filter((c) => c.featured);
  const films = content.filter((c) => c.type === 'filme');
  const recent = [...content].sort((a, b) => b.addedAt.localeCompare(a.addedAt)).slice(0, 10);
  const cars = content.filter((c) => c.genres.includes('Automóveis'));
  const shorts = content.filter((c) => c.type === 'curta' && !c.genres.includes('Automóveis'));

  return (
    <div className="page page--home">
      <Hero items={featured.length ? featured : content.slice(0, 5)} mobile={mobile} />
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
        {films.length > 0 && <Row title="Filmes" to="/categoria/filmes" variant="poster">{films.map((it) => <PosterCard key={it.id} item={it} />)}</Row>}
        {cars.length > 0 && <Row title="Automóveis" to="/categoria/automoveis">{cars.map((it) => <WideCard key={it.id} item={it} />)}</Row>}
        {shorts.length > 0 && <Row title="Curtas" to="/categoria/curtas">{shorts.map((it) => <WideCard key={it.id} item={it} />)}</Row>}
        <section className="row">
          <header className="row__head"><h2 className="section-title">Categorias</h2>{mobile && <Link className="row__more" to="/categorias">Ver mais <Icon name="chevronRight" size={16} /></Link>}</header>
          <CategoryChips mobile={mobile} />
        </section>
        {profile?.kids && <p className="muted small center">Perfil infantil: mostrando apenas títulos com classificação Livre.</p>}
      </div>
    </div>
  );
}
