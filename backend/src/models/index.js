// Models: convertem linhas do banco (snake_case) nas entidades que a API entrega.
import { maskUrl } from '../utils/url.js';

export const toUser = (r) => r && { id: r.id, name: r.name, email: r.email, createdAt: r.created_at };

export const toProfile = (r) => r && {
  id: r.id, name: r.name, color: r.color, kids: !!r.kids, maxRating: r.max_rating, autoplay: !!r.autoplay, createdAt: r.created_at,
};

// `src` só acompanha o detalhe: o endereço pode conter credenciais do usuário e a listagem não precisa dele.
export const toContent = (r, { withSource = false } = {}) => {
  if (!r) return null;
  const m = JSON.parse(r.metadata);
  return {
    id: r.id, title: r.title, type: r.type, image: r.image, year: r.year, duration: r.duration, rating: r.rating,
    ratingSuggested: !!m.ratingSuggested, synopsis: r.synopsis, externalId: r.external_id,
    seriesTitle: r.series_title, season: r.season, episode: r.episode,
    genres: r.genres ? JSON.parse(r.genres) : [],
    cast: m.cast || [], director: m.director || [], audio: m.audio || [], subtitles: m.subtitles || [], quality: m.quality || [],
    producer: m.producer || null, license: m.license || null,
    featured: !!r.featured, addedAt: r.added_at,
    ...(withSource ? { src: r.url } : {}),
  };
};

export const toList = (r) => r && {
  id: r.id, name: r.name, origin: r.origin, fileName: r.file_name, sourceUrl: maskUrl(r.source_url), format: r.format,
  active: !!r.active, status: r.status, itemCount: r.item_count ?? 0,
  refreshIntervalHours: r.refresh_interval_hours, nextRefreshAt: r.next_refresh_at, lastProcessedAt: r.last_processed_at,
  createdAt: r.created_at, updatedAt: r.updated_at,
  lastRun: r.last_run ? toRunSummary(JSON.parse(r.last_run)) : null,
};

const toRunSummary = (r) => ({
  id: r.id, status: r.status, phase: r.phase, progress: r.progress, total: r.total, processed: r.processed, duplicated: r.duplicated,
  rejected: r.rejected, stored: r.stored, unchanged: !!r.unchanged, error: r.error_code ? { code: r.error_code, message: r.error_message } : null,
  finishedAt: r.finished_at,
});

export const toRun = (r) => r && {
  id: r.id, listId: r.list_id, listName: r.list_name, origin: r.origin, trigger: r.trigger, status: r.status, phase: r.phase, progress: r.progress,
  format: r.format, total: r.total, processed: r.processed, duplicated: r.duplicated, rejected: r.rejected, stored: r.stored,
  added: r.added, removed: r.removed, unchanged: !!r.unchanged, issues: JSON.parse(r.issues),
  error: r.error_code ? { code: r.error_code, message: r.error_message } : null,
  createdAt: r.created_at, startedAt: r.started_at, finishedAt: r.finished_at,
};

export const toProgress = (r) => {
  const pct = r.duration ? r.position / r.duration : 0;
  return { position: r.position, duration: r.duration, pct, finished: pct >= 0.95, hidden: !!r.hidden, updatedAt: r.updated_at };
};

export const toNotification = (r) => ({ id: r.id, title: r.title, body: r.body, kind: r.kind, read: !!r.read, at: r.at });
