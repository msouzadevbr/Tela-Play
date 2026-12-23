import { useRef } from 'react';
import { Link } from 'react-router-dom';
import Icon from './Icon.jsx';

export default function Row({ title, to, linkLabel = 'Ver mais', children, variant = 'wide' }) {
  const ref = useRef(null);
  const scroll = (dir) => ref.current?.scrollBy({ left: dir * ref.current.clientWidth * 0.85, behavior: 'smooth' });
  return (
    <section className={`row row--${variant}`} aria-label={title}>
      <header className="row__head">
        <h2 className="section-title">{title}</h2>
        {to && <Link className="row__more" to={to}>{linkLabel} <Icon name="chevronRight" size={16} /></Link>}
      </header>
      <div className="row__wrap">
        <button className="row__arrow row__arrow--l" aria-label="Rolar para a esquerda" onClick={() => scroll(-1)}><Icon name="chevronLeft" /></button>
        <div className="row__track" ref={ref}>{children}</div>
        <button className="row__arrow row__arrow--r" aria-label="Rolar para a direita" onClick={() => scroll(1)}><Icon name="chevronRight" /></button>
      </div>
    </section>
  );
}
