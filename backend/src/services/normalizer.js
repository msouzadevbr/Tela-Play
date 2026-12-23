// Transforma o registro bruto de qualquer formato no registro padrão do banco, ou explica por que é inválido.
// Regra: só usa o que está na lista. O que falta fica nulo.
import { clean, norm, slugify } from '../utils/text.js';
import { httpUrl, urlKey } from '../utils/url.js';
import { RATING_ORDER } from '../utils/ratings.js';

const VIDEO_FILE = /\.(mp4|mkv|avi|mov|webm|m4v|wmv|flv|mpg|mpeg|ogv)$/i;
// Como as listas escrevem temporada e episódio. Os grupos são: série, temporada, episódio, nome do episódio.
const EPISODE = [
  /^(.*?)\b[ST](\d{1,2})[\s._:-]*EP?[\s.]*(\d{1,4})\b(.*)$/i, // S01E02, S1 E2, T01E02, T1:EP2
  /^(.*?)\b(?:Temporada|Temp\.?|Season)\s*(\d{1,2})[\s.,|:-]*(?:Epis[oó]dio|Episode|Cap[ií]tulo|Cap\.?|Ep\.?)\s*(\d{1,4})\b(.*)$/i,
  /^(.*?)\b(\d{1,2})[ªa]?\s*(?:Temporada|Temp\.?)[\s.,|:-]*(?:Epis[oó]dio|Cap[ií]tulo|Cap\.?|Ep\.?)\s*(\d{1,4})\b(.*)$/i,
];
// Estes também aparecem em filmes e canais ("Star Wars Episódio 4", "Off-road 4x4"): só valem se a lista já indica que é série.
const EPISODE_IN_SERIES = [
  /^(.*?)\b(\d{1,2})x(\d{1,3})\b(.*)$/i,
  /^(.*?)\b(?:Epis[oó]dio|Episode|Cap[ií]tulo|Cap\.?|Ep\.?)()\s*(\d{1,4})\b(.*)$/i,
];
// Categorias do iptv-org, que vêm em inglês. "Undefined" quer dizer que o canal não tem categoria.
const IPTV_ORG = {
  Animation: 'Animação', Auto: 'Automóveis', Business: 'Negócios', Classic: 'Clássicos', Comedy: 'Comédia', Cooking: 'Culinária', Culture: 'Cultura',
  Documentary: 'Documentários', Education: 'Educação', Entertainment: 'Entretenimento', Family: 'Família', General: 'Geral', Kids: 'Infantil',
  Legislative: 'Legislativo', Lifestyle: 'Estilo de vida', Movies: 'Filmes', Music: 'Música', News: 'Notícias', Outdoor: 'Ar livre', Public: 'Pública',
  Relax: 'Relaxamento', Religious: 'Religião', Science: 'Ciência', Series: 'Séries', Shop: 'Compras', Sports: 'Esportes', Travel: 'Viagem', Weather: 'Clima', Undefined: '',
};
const SERIES_WORDS = ['serie', 'series', 'novela', 'novelas', 'dorama', 'doramas', 'temporada', 'temporadas'];
const YEAR = /[([]((?:19|20)\d{2})[)\]]/;
const QUALITY = /\b(4K|UHD|FHD|HD|SD|2160p|1080p|720p|480p)\b/gi;
const TYPES = {
  canal: 'canal', canais: 'canal', channel: 'canal', live: 'canal', stream: 'canal', tv: 'canal',
  filme: 'filme', filmes: 'filme', movie: 'filme', movies: 'filme', vod: 'filme',
  serie: 'serie', series: 'serie', tvshows: 'serie', episode: 'serie', curta: 'curta', short: 'curta',
};

const ENTITIES = { amp: '&', quot: '"', apos: "'", lt: '<', gt: '>', nbsp: ' ' };
// Algumas listas trazem os nomes com códigos de HTML ("Tom &amp; Jerry"). Vira texto; quem escapa na tela é o React.
const plain = (v) => (typeof v !== 'string' || !v.includes('&') ? v : v.replace(/&(#x?[\da-f]{1,6}|[a-z]{2,6});/gi, (all, k) => {
  if (k[0] !== '#') return ENTITIES[k.toLowerCase()] ?? all;
  const code = /^#x/i.test(k) ? Number.parseInt(k.slice(2), 16) : Number(k.slice(1));
  return code > 31 && code <= 0x10ffff ? String.fromCodePoint(code) : all;
}));
const edges = (s) => clean(s).replace(/^[\s._|:,–-]+|[\s._|:,([–-]+$/g, '');
function readEpisode(title, inSeries) {
  for (const re of inSeries ? [...EPISODE, ...EPISODE_IN_SERIES] : EPISODE) {
    const m = title.match(re);
    if (m) return { series: edges(m[1]), season: m[2] ? Number(m[2]) : null, episode: Number(m[3]), name: edges(m[4]).replace(/^[)\]][\s._|:-]*/, '') || null };
  }
  return null;
}

const names = (v) => (Array.isArray(v) ? v : String(v ?? '').split(/[;,|]/)).map((x) => clean(x, 120)).filter(Boolean).slice(0, 30);

function guessType({ raw, url, groupWords, isEpisode, year }) {
  const explicit = TYPES[slugify(clean(raw.type, 30)).replace(/-/g, '')];
  if (explicit) return explicit;
  // Caminhos padronizados de servidores de lista: /movie/, /series/ e /live/.
  if (/\/movie\//i.test(url.pathname)) return 'filme';
  if (/\/series\//i.test(url.pathname)) return 'serie';
  if (/\/live\//i.test(url.pathname)) return 'canal';
  if (isEpisode) return 'serie';
  const has = (...w) => w.some((x) => groupWords.includes(x));
  const recorded = VIDEO_FILE.test(url.pathname) || Number(raw.duration) > 0 || year;
  if (!recorded) return 'canal';
  if (has('curta', 'curtas')) return 'curta';
  if (has(...SERIES_WORDS) && !has('filme', 'filmes')) return 'serie';
  return 'filme';
}

function fileTitle(url) {
  let name;
  try { name = decodeURIComponent(url.pathname.split('/').pop()); } catch { return ''; }
  name = name.replace(/\.[a-z0-9]{2,5}$/i, '').replace(/[._]+/g, ' ').trim();
  return /\p{L}{2,}/u.test(name) ? name : '';
}

// Atributos do #EXTINF como vieram, para uso futuro (guia de programação, outra integração). Ficam só no banco.
const rawAttrs = (a) => Object.fromEntries(Object.entries(a).slice(0, 30).map(([k, v]) => [k.slice(0, 60), clean(v, 500)]).filter(([, v]) => v));

export function normalize(raw) {
  if (!clean(raw.url, 4000)) return { invalid: 'Registro sem endereço' };
  const url = httpUrl(String(raw.url));
  if (!url) return { invalid: 'Endereço inválido ou protocolo não suportado (use http ou https)' };
  // Lista simples, só com endereços: o nome do arquivo identifica o item.
  const title = clean(plain(raw.title)) || (raw.hasInfo ? '' : clean(fileTitle(url)));
  if (!title) return { invalid: 'Registro sem nome' };

  const split = (v, by) => (Array.isArray(v) ? v : String(plain(v) ?? '').split(by)).map((g) => clean(g, 120)).filter(Boolean);
  const groups = split(raw.group, ';');
  const categories = [];
  for (const original of [...groups, ...split(raw.genre, /[;,/|]/)]) {
    const name = Object.hasOwn(IPTV_ORG, original) ? IPTV_ORG[original] : original;
    const slug = slugify(name);
    if (slug && !categories.some((c) => c.slug === slug)) categories.push({ slug, name });
  }
  const yearNum = Number(clean(raw.year, 4)) || Number(title.match(YEAR)?.[1]) || null;
  const year = yearNum >= 1880 && yearNum <= 2100 ? yearNum : null;
  const type = guessType({ raw, url, year, isEpisode: !!readEpisode(title), groupWords: norm(groups.join(' ')).split(/[^a-z0-9]+/) });
  // Item de série sem número de episódio continua sendo série: temporada e episódio ficam vazios, sem adivinhar.
  const ep = type === 'serie' ? readEpisode(title, true) : null;
  const duration = Math.round(Number(raw.duration));
  const ratingText = clean(raw.rating, 20).toUpperCase().replace(/^(LIVRE|AL|L)$/, 'L').replace(/^A?(\d{2})\+?( ANOS)?$/, '$1');
  const image = httpUrl(raw.image)?.href || null;

  return {
    record: {
      id: raw.fixedId, urlKey: urlKey(url), url: url.href, title, type, image, year, categories: categories.slice(0, 10),
      duration: type !== 'canal' && duration > 0 ? duration : null,
      rating: RATING_ORDER.includes(ratingText) ? ratingText : null,
      synopsis: clean(plain(raw.synopsis), 2000) || null,
      externalId: clean(raw.externalId, 200) || null,
      seriesTitle: type === 'serie' ? ep?.series || title : null, season: ep?.season ?? null, episode: ep?.episode ?? null,
      metadata: {
        audio: names(raw.language), cast: names(raw.cast), director: names(raw.director),
        quality: [...new Set((title.match(QUALITY) || []).map((q) => (/p$/i.test(q) ? q.toLowerCase() : q.toUpperCase())))],
        ...(ep?.name ? { episodeTitle: ep.name } : {}),
        ...(raw.attrs ? { attrs: rawAttrs(raw.attrs) } : {}),
        ...(clean(raw.country, 60) ? { country: clean(raw.country, 60) } : {}),
      },
    },
  };
}
