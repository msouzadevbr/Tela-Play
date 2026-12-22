// Transforma o registro bruto de qualquer formato no registro padrão do banco, ou explica por que é inválido.
// Regra: só usa o que está na lista. O que falta fica nulo.
import { clean, norm, slugify } from '../utils/text.js';
import { httpUrl, urlKey } from '../utils/url.js';
import { RATING_ORDER } from '../utils/ratings.js';

const VIDEO_FILE = /\.(mp4|mkv|avi|mov|webm|m4v|wmv|flv|mpg|mpeg|ogv)$/i;
const EPISODE = /^(.*?)[\s._|-]*\bS(\d{1,2})\s*[\s._-]?E(\d{1,4})\b/i;
const YEAR = /[([]((?:19|20)\d{2})[)\]]/;
const QUALITY = /\b(4K|UHD|FHD|HD|SD|2160p|1080p|720p|480p)\b/gi;
const TYPES = {
  canal: 'canal', canais: 'canal', channel: 'canal', live: 'canal', stream: 'canal', tv: 'canal',
  filme: 'filme', filmes: 'filme', movie: 'filme', movies: 'filme', vod: 'filme',
  serie: 'serie', series: 'serie', tvshows: 'serie', episode: 'serie', curta: 'curta', short: 'curta',
};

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
  if (has('serie', 'series') && !has('filme', 'filmes')) return 'serie';
  return 'filme';
}

function fileTitle(url) {
  let name;
  try { name = decodeURIComponent(url.pathname.split('/').pop()); } catch { return ''; }
  name = name.replace(/\.[a-z0-9]{2,5}$/i, '').replace(/[._]+/g, ' ').trim();
  return /\p{L}{2,}/u.test(name) ? name : '';
}

export function normalize(raw) {
  if (!clean(raw.url, 4000)) return { invalid: 'Registro sem endereço' };
  const url = httpUrl(String(raw.url));
  if (!url) return { invalid: 'Endereço inválido ou protocolo não suportado (use http ou https)' };
  // Lista simples, só com endereços: o nome do arquivo identifica o item.
  const title = clean(raw.title) || (raw.hasInfo ? '' : clean(fileTitle(url)));
  if (!title) return { invalid: 'Registro sem nome' };

  const groups = (Array.isArray(raw.group) ? raw.group : String(raw.group ?? '').split(';')).map((g) => clean(g, 120)).filter(Boolean);
  const categories = [];
  for (const name of groups) {
    const slug = slugify(name);
    if (slug && !categories.some((c) => c.slug === slug)) categories.push({ slug, name });
  }
  const ep = title.match(EPISODE);
  const yearNum = Number(clean(raw.year, 4)) || Number(title.match(YEAR)?.[1]) || null;
  const year = yearNum >= 1880 && yearNum <= 2100 ? yearNum : null;
  const type = guessType({ raw, url, year, isEpisode: !!ep, groupWords: norm(groups.join(' ')).split(/[^a-z0-9]+/) });
  const duration = Math.round(Number(raw.duration));
  const ratingText = clean(raw.rating, 20).toUpperCase().replace(/^(LIVRE|AL|L)$/, 'L').replace(/^A?(\d{2})\+?( ANOS)?$/, '$1');
  const image = httpUrl(raw.image)?.href || null;

  return {
    record: {
      id: raw.fixedId, urlKey: urlKey(url), url: url.href, title, type, image, year, categories: categories.slice(0, 10),
      duration: type !== 'canal' && duration > 0 ? duration : null,
      rating: RATING_ORDER.includes(ratingText) ? ratingText : null,
      synopsis: clean(raw.synopsis, 2000) || null,
      externalId: clean(raw.externalId, 200) || null,
      seriesTitle: ep ? clean(ep[1]) || null : null, season: ep ? Number(ep[2]) : null, episode: ep ? Number(ep[3]) : null,
      metadata: {
        audio: names(raw.language), cast: names(raw.cast), director: names(raw.director),
        quality: [...new Set((title.match(QUALITY) || []).map((q) => (/p$/i.test(q) ? q.toLowerCase() : q.toUpperCase())))],
        ...(clean(raw.country, 60) ? { country: clean(raw.country, 60) } : {}),
      },
    },
  };
}
