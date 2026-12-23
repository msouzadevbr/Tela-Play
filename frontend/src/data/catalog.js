// Apoio à exibição do catálogo. Os títulos e categorias vêm da API.
export const RATING_ORDER = ['L', '10', '12', '14', '16', '18'];

const ICONS = { filmes: 'film', curtas: 'clapper', animacao: 'star', infantil: 'kids', ficcao: 'rocket', automoveis: 'car', esportes: 'ball', series: 'tv' };
export const categoryIcon = (c) => ICONS[c.id] || ICONS[c.section] || (/^filmes?\b/i.test(c.label) ? 'film' : /^s[ée]ries?\b/i.test(c.label) ? 'tv' : /^(canais|canal|tv)\b/i.test(c.label) ? 'live' : 'grid');

// Junta só o que existe: listas importadas nem sempre trazem ano, gênero ou duração.
export const metaLine = (...parts) => parts.filter(Boolean).join(' · ');

export const formatDuration = (s) => {
  if (!s && s !== 0) return '';
  const m = Math.round(s / 60);
  if (m < 1) return `${Math.round(s)} s`;
  if (m < 60) return `${m} min`;
  return `${Math.floor(m / 60)}h ${m % 60}min`;
};
export const formatTime = (s) => {
  if (!isFinite(s)) return '0:00';
  s = Math.max(0, Math.floor(s));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
  return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(sec).padStart(2, '0');
};

// "T1:E2". A lista pode não informar a temporada, ou nem o episódio.
export const episodeLabel = (it) => [it.season != null && `T${it.season}`, it.episode != null && `E${it.episode}`].filter(Boolean).join(':');
export const seasonLabel = (n) => (n === null ? 'Episódios' : n === 0 ? 'Especiais' : `Temporada ${n}`);
// Uma série não toca sozinha: o botão de assistir leva à página dela, onde estão os episódios.
export const watchPath = (it) => (it.kind === 'series' ? `/titulo/${it.id}` : `/assistir/${it.id}`);
const count = (n, one, many) => `${n.toLocaleString('pt-BR')} ${n === 1 ? one : many}`;
export const seriesSize = (it) => (it.kind !== 'series' ? null : metaLine(it.seasonCount > 0 && count(it.seasonCount, 'temporada', 'temporadas'), it.episodeCount > 0 && count(it.episodeCount, 'episódio', 'episódios')));
