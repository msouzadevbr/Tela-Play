// Seções fixas da interface (menu, categorias). Cada grupo da lista é associado a uma seção pelas palavras do nome:
// "Canais | Esportes" entra em Esportes, "Filmes - Ficção Científica" entra em Ficção científica.
export const SECTIONS = [
  { id: 'filmes', label: 'Filmes', type: 'filme' },
  { id: 'curtas', label: 'Curtas', type: 'curta' },
  { id: 'animacao', label: 'Animação', words: ['animacao', 'animacoes', 'animation'] },
  { id: 'infantil', label: 'Infantil', words: ['infantil', 'infantis', 'kids'], freeFilms: true },
  { id: 'ficcao', label: 'Ficção científica', words: ['ficcao', 'scifi'] },
  { id: 'automoveis', label: 'Automóveis', words: ['automoveis', 'carros'] },
  { id: 'esportes', label: 'Esportes', words: ['esporte', 'esportes', 'sport', 'sports'] },
  { id: 'series', label: 'Séries', type: 'serie' },
];

export function sectionOf(slug) {
  const words = slug.split('-');
  return SECTIONS.find((s) => s.words?.some((w) => words.includes(w)))?.id ?? null;
}

// Traduz o id usado na URL (/categoria/:id) para o critério de busca do repositório.
export function categoryFilter(id) {
  const s = SECTIONS.find((x) => x.id === id);
  return s ? { type: s.type, section: s.words ? s.id : undefined, freeFilms: s.freeFilms, slug: id } : { slug: id };
}
