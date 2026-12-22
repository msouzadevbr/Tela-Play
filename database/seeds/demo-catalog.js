// Catálogo de demonstração com conteúdo REAL e de distribuição livre.
// - Filmes abertos da Blender Foundation (licença Creative Commons Attribution).
// - Clipes de exemplo publicados pelo Google no bucket público "gtv-videos-bucket".
// Classificação indicativa: sugestão interna (estes títulos não passaram pelo ClassInd).
// Gravado no banco na inicialização (services/demoCatalog.js) e exibido só se o usuário ativar.
// ATENÇÃO: em 2026 o Google fechou o acesso público a este bucket (HTTP 403). Os títulos aparecem,
// mas vídeos e imagens só voltam a carregar se DEMO_MEDIA_BASE (no .env) apontar para uma cópia sua.

const DEFAULT_BASE = 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/';

export function buildDemoCatalog(base = DEFAULT_BASE) {
const BASE = base.endsWith('/') ? base : base + '/';

const blender = (o) => ({
  type: 'filme',
  producer: 'Blender Foundation',
  license: 'Creative Commons Attribution',
  audio: ['Inglês'],
  subtitles: [],
  quality: ['HD'],
  ...o,
  src: BASE + o.file + '.mp4',
  image: BASE + 'images/' + o.file + '.jpg',
});

const clip = (o) => ({
  type: 'curta',
  producer: o.producer || 'Google (amostra pública)',
  license: 'Amostra pública para testes de reprodução',
  audio: ['Inglês'],
  subtitles: [],
  quality: ['HD'],
  rating: 'L',
  cast: [],
  director: [],
  ...o,
  src: BASE + o.file + '.mp4',
  image: BASE + 'images/' + o.file + '.jpg',
});

return [
  blender({
    id: 'sintel', file: 'Sintel', title: 'Sintel', year: 2010, duration: 888, rating: '12',
    genres: ['Fantasia', 'Aventura', 'Animação'],
    director: ['Colin Levy'], cast: ['Halina Reijn', 'Thom Hoffman'],
    synopsis: 'Uma jovem guerreira atravessa terras geladas e desertos em busca do pequeno dragão que criou e perdeu.',
    featured: true, addedAt: '2026-12-10',
  }),
  blender({
    id: 'tears-of-steel', file: 'TearsOfSteel', title: 'Tears of Steel', year: 2012, duration: 734, rating: '12',
    genres: ['Ficção científica', 'Ação'],
    director: ['Ian Hubert'], cast: ['Derek de Lint', 'Sergio Hasselbaink', 'Rogier Schippers', 'Vanja Rukavina', 'Denise Rebergen'],
    synopsis: 'Em uma Amsterdã do futuro, um grupo de cientistas tenta salvar o mundo de robôs revivendo um momento do passado.',
    featured: true, addedAt: '2026-12-08',
  }),
  blender({
    id: 'big-buck-bunny', file: 'BigBuckBunny', title: 'Big Buck Bunny', year: 2008, duration: 596, rating: 'L',
    genres: ['Animação', 'Comédia', 'Infantil'],
    director: ['Sacha Goedegebure'], cast: [],
    synopsis: 'Um coelho gigante e pacato decide dar o troco em três roedores encrenqueiros que atormentam a floresta.',
    featured: true, addedAt: '2026-12-05',
  }),
  blender({
    id: 'elephants-dream', file: 'ElephantsDream', title: 'Elephants Dream', year: 2006, duration: 654, rating: '10',
    genres: ['Animação', 'Ficção científica', 'Surreal'],
    director: ['Bassam Kurdali'], cast: ['Tygo Gernandt', 'Cas Jansen'],
    synopsis: 'Dois personagens exploram uma máquina gigantesca e enxergam o mesmo mundo de formas completamente diferentes.',
    featured: true, addedAt: '2026-12-01',
  }),
  clip({ id: 'for-bigger-blazes', file: 'ForBiggerBlazes', title: 'For Bigger Blazes', year: 2013, genres: ['Curta', 'Demonstração'], synopsis: 'Clipe curto usado para testar reprodução e transmissão para a TV.', addedAt: '2026-11-20' }),
  clip({ id: 'for-bigger-escapes', file: 'ForBiggerEscapes', title: 'For Bigger Escapes', year: 2013, genres: ['Curta', 'Demonstração'], synopsis: 'Clipe curto de aventura usado em testes de reprodução.', addedAt: '2026-11-20' }),
  clip({ id: 'for-bigger-fun', file: 'ForBiggerFun', title: 'For Bigger Fun', year: 2013, genres: ['Curta', 'Demonstração'], synopsis: 'Clipe de um minuto usado em testes de reprodução.', addedAt: '2026-11-20' }),
  clip({ id: 'for-bigger-joyrides', file: 'ForBiggerJoyrides', title: 'For Bigger Joyrides', year: 2013, genres: ['Curta', 'Demonstração'], synopsis: 'Clipe curto usado em testes de reprodução.', addedAt: '2026-11-20' }),
  clip({ id: 'for-bigger-meltdowns', file: 'ForBiggerMeltdowns', title: 'For Bigger Meltdowns', year: 2013, genres: ['Curta', 'Demonstração'], synopsis: 'Clipe curto usado em testes de reprodução.', addedAt: '2026-11-20' }),
  clip({ id: 'subaru-outback', file: 'SubaruOutbackOnStreetAndDirt', title: 'Subaru Outback na rua e na terra', year: 2013, producer: 'Garage419', genres: ['Automóveis', 'Curta'], synopsis: 'Avaliação do Subaru Outback no asfalto e em estrada de terra.', addedAt: '2026-11-15' }),
  clip({ id: 'vw-gti', file: 'VolkswagenGTIReview', title: 'Volkswagen GTI — Avaliação', year: 2013, producer: 'Garage419', genres: ['Automóveis', 'Curta'], synopsis: 'Avaliação do Volkswagen GTI.', addedAt: '2026-11-15' }),
  clip({ id: 'bullrun', file: 'WeAreGoingOnBullrun', title: 'We Are Going On Bullrun', year: 2013, producer: 'Garage419', genres: ['Automóveis', 'Curta'], synopsis: 'A equipe se prepara para participar do rali Bullrun.', addedAt: '2026-11-15' }),
  clip({ id: 'car-for-a-grand', file: 'WhatCarCanYouGetForAGrand', title: 'Que carro dá para comprar com mil dólares?', year: 2013, producer: 'Garage419', genres: ['Automóveis', 'Curta'], synopsis: 'O desafio de encontrar um carro usado com um orçamento mínimo.', addedAt: '2026-11-15' }),
];
}
