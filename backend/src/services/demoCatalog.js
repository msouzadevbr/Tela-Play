// Grava o catálogo de demonstração no banco como uma fonte desligada, que o administrador pode ativar. Executado a cada início; é idempotente.
import { buildDemoCatalog } from '../../../database/seeds/demo-catalog.js';
import { CATALOG_OWNER } from '../repositories/contentRepository.js';
import { nowIso, slugify } from '../utils/text.js';
import { urlKey } from '../utils/url.js';
import { sectionOf } from './sections.js';

const LIST_ID = 'demo';

export function seedDemoCatalog({ lists, contents, base }) {
  const now = nowIso();
  if (!lists.findRow(LIST_ID)) {
    lists.insert({ id: LIST_ID, userId: CATALOG_OWNER, name: 'Catálogo de demonstração', origin: 'upload', fileName: null, sourceUrl: null, format: 'json', refreshIntervalHours: 0, now });
    lists.update(LIST_ID, { status: 'ready', lastProcessedAt: now });
  }
  const records = buildDemoCatalog(base).map((c) => ({
    id: c.id, urlKey: `demo:${c.id}`, url: new URL(c.src).href, title: c.title, type: c.type, image: c.image, year: c.year, duration: c.duration ?? null, rating: c.rating,
    synopsis: c.synopsis, externalId: null, seriesTitle: null, season: null, episode: null, featured: c.featured, addedAt: `${c.addedAt}T00:00:00.000Z`,
    categories: c.genres.map((name) => ({ name, slug: slugify(name) })),
    metadata: { cast: c.cast, director: c.director, audio: c.audio, subtitles: c.subtitles, quality: c.quality, producer: c.producer, license: c.license, ratingSuggested: true },
  }));
  contents.saveBatch(CATALOG_OWNER, LIST_ID, 'seed', records, { firstPosition: 0, sectionOf, now });
}
