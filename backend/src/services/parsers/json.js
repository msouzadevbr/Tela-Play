// Leitor de listas em JSON: um array de registros, ou um objeto com items/contents/channels/data.
import { unprocessable } from '../../utils/errors.js';

const pick = (o, ...keys) => { for (const k of keys) if (o[k] !== undefined && o[k] !== null && o[k] !== '') return o[k]; return undefined; };

export function* parseJson(text) {
  let data;
  try { data = JSON.parse(text); } catch { throw unprocessable('FORMATO_INVALIDO', 'O conteúdo parece JSON, mas está malformado.'); }
  const items = Array.isArray(data) ? data : ['items', 'contents', 'channels', 'data'].map((k) => data?.[k]).find(Array.isArray);
  if (!items) throw unprocessable('FORMATO_INCOMPATIVEL', 'O JSON não contém uma lista de registros.');
  for (let i = 0; i < items.length; i++) {
    const o = items[i] && typeof items[i] === 'object' ? items[i] : {};
    yield {
      line: i + 1, offset: Math.floor((i / items.length) * text.length), hasInfo: true,
      url: pick(o, 'url', 'src', 'link', 'stream_url'), title: pick(o, 'title', 'name', 'nome', 'titulo'),
      group: pick(o, 'genres', 'categories', 'category', 'categoria', 'group'), duration: pick(o, 'duration', 'duracao') ?? null,
      externalId: pick(o, 'id', 'tvg_id', 'tvgId'), image: pick(o, 'image', 'logo', 'poster', 'cover'), type: pick(o, 'type', 'tipo'),
      synopsis: pick(o, 'synopsis', 'description', 'sinopse', 'plot'), year: pick(o, 'year', 'ano'), language: pick(o, 'audio', 'language'),
      country: pick(o, 'country'), rating: pick(o, 'age_rating', 'ageRating', 'classificacao'), cast: pick(o, 'cast', 'elenco'), director: pick(o, 'director', 'direcao'),
    };
  }
}
