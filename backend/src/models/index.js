// Models: convertem linhas do banco (snake_case) nas entidades que a API entrega.
import { httpUrl, maskUrl } from '../utils/url.js';

// O e-mail é obrigatório na tabela, mas o administrador pode criar contas só com usuário e senha.
const NO_EMAIL = '@sem-email.invalid';
export const noEmail = (id) => id + NO_EMAIL;
const email = (r) => (r.email.endsWith(NO_EMAIL) ? null : r.email);

export const toUser = (r) => r && { id: r.id, name: r.name, username: r.username, email: email(r), role: r.role, createdAt: r.created_at };
// Visão do administrador.
export const toAccount = (r) => r && { ...toUser(r), active: !!r.active, profileCount: r.profile_count, lastLoginAt: r.last_login_at };

export const toProfile = (r) => r && {
  id: r.id, name: r.name, color: r.color, kids: !!r.kids, maxRating: r.max_rating, autoplay: !!r.autoplay, createdAt: r.created_at,
};

// Endereços de fontes de IPTV costumam levar usuário e senha. Por isso o cliente recebe um endereço do próprio TelaPlay+
// (/media/...), e quem fala com a fonte é o servidor. Exceção: PLAYBACK_MODE=direct entrega o endereço original do vídeo.
// Capas de sites públicos vão direto. As que ficam no servidor da fonte, ou têm parâmetros, passam pelo TelaPlay+.
// A capa de uma série também: ela não tem endereço próprio para comparar.
const publicImage = (r) => {
  const u = r.image && httpUrl(r.image);
  if (!u) return null;
  return !r.url || u.search || u.username || u.password || u.hostname === httpUrl(r.url)?.hostname ? `/media/${encodeURIComponent(r.id)}/image` : r.image;
};

// Sem o endereço do vídeo: ele só sai em /player/:id (ver streamService).
export const toContent = (r) => {
  if (!r) return null;
  const m = JSON.parse(r.metadata);
  return {
    id: r.id, kind: r.kind, title: r.title, type: r.type, image: publicImage(r), year: r.year, duration: r.duration, rating: r.rating,
    ratingSuggested: !!m.ratingSuggested, synopsis: r.synopsis, externalId: r.external_id,
    ...(r.kind === 'series' ? { seasonCount: r.season_count ?? 0, episodeCount: r.episode_count ?? 0 } : {}),
    ...(r.kind === 'episode' ? { seriesId: r.series_id, seriesTitle: r.series_title, season: r.season, episode: r.episode, episodeTitle: m.episodeTitle || null } : {}),
    genres: r.genres ? JSON.parse(r.genres) : [],
    cast: m.cast || [], director: m.director || [], audio: m.audio || [], subtitles: m.subtitles || [], quality: m.quality || [],
    producer: m.producer || null, license: m.license || null,
    featured: !!r.featured, addedAt: r.added_at,
  };
};

export const toList = (r) => r && {
  id: r.id, name: r.name, origin: r.origin, fileName: r.file_name, sourceUrl: maskUrl(r.source_url), format: r.format,
  active: !!r.active, status: r.status, itemCount: r.item_count ?? 0,
  refreshIntervalHours: r.refresh_interval_hours, nextRefreshAt: r.next_refresh_at, lastProcessedAt: r.last_processed_at,
  failures: r.failures, importedFrom: r.imported_from,
  createdAt: r.created_at, updatedAt: r.updated_at,
  lastRun: r.last_run ? toRunSummary(JSON.parse(r.last_run)) : null,
};

const toRunSummary = (r) => ({
  id: r.id, status: r.status, phase: r.phase, progress: r.progress, total: r.total, processed: r.processed, duplicated: r.duplicated,
  rejected: r.rejected, stored: r.stored, unchanged: !!r.unchanged, error: r.error_code ? { code: r.error_code, message: r.error_message } : null,
  added: r.added, updated: r.updated, removed: r.removed, finishedAt: r.finished_at,
  durationMs: r.started_at && r.finished_at ? Date.parse(r.finished_at) - Date.parse(r.started_at) : null,
});

export const toRun = (r) => r && {
  id: r.id, listId: r.list_id, listName: r.list_name, origin: r.origin, trigger: r.trigger, status: r.status, phase: r.phase, progress: r.progress,
  format: r.format, total: r.total, processed: r.processed, duplicated: r.duplicated, rejected: r.rejected, stored: r.stored,
  added: r.added, updated: r.updated, removed: r.removed, unchanged: !!r.unchanged, byType: JSON.parse(r.by_type), issues: JSON.parse(r.issues),
  error: r.error_code ? { code: r.error_code, message: r.error_message } : null,
  createdAt: r.created_at, startedAt: r.started_at, finishedAt: r.finished_at,
  durationMs: r.started_at && r.finished_at ? Date.parse(r.finished_at) - Date.parse(r.started_at) : null,
};

export const toProgress = (r) => {
  const pct = r.duration ? r.position / r.duration : 0;
  return { position: r.position, duration: r.duration, pct, finished: pct >= 0.95, hidden: !!r.hidden, updatedAt: r.updated_at };
};

export const toNotification = (r) => ({ id: r.id, title: r.title, body: r.body, kind: r.kind, read: !!r.read, at: r.at });
