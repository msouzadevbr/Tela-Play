// Monta as dependências (banco -> repositórios -> serviços). Os testes usam a mesma montagem com outra configuração.
import { createLogger } from './config/logger.js';
import { openDatabase } from '../../database/connection.js';
import { migrate } from '../../database/migrate.js';
import { accountRepository } from './repositories/accountRepository.js';
import { contentRepository } from './repositories/contentRepository.js';
import { libraryRepository } from './repositories/libraryRepository.js';
import { listRepository } from './repositories/listRepository.js';
import { accountService } from './services/accountService.js';
import { catalogService } from './services/catalogService.js';
import { seedDemoCatalog } from './services/demoCatalog.js';
import { createCatalogCache } from './services/catalogCache.js';
import { libraryService } from './services/libraryService.js';
import { createLinkFetcher } from './services/linkFetcher.js';
import { listService } from './services/listService.js';
import { settingsRepository } from './repositories/settingsRepository.js';
import { streamService } from './services/streamService.js';

export function createContainer(config, overrides = {}) {
  const log = overrides.log || createLogger(config.logLevel);
  const db = openDatabase(config.databaseFile);
  const applied = migrate(db);
  if (applied.length) log.info({ event: 'db.migrated', applied }, 'migrations aplicadas');
  const repos = { accounts: accountRepository(db), contents: contentRepository(db), lists: listRepository(db), library: libraryRepository(db), settings: settingsRepository(db) };
  seedDemoCatalog({ ...repos, base: config.demoMediaBase });
  const fetcher = overrides.fetcher || createLinkFetcher(config.link);
  const cache = createCatalogCache();
  // Os vídeos podem estar em outros servidores, então LINK_ALLOWED_HOSTS vale só para as listas.
  const media = createLinkFetcher({ ...config.link, allowedHosts: [], maxRedirects: Math.max(3, config.link.maxRedirects), maxBytes: 5 * 1024 * 1024, keepAlive: true });
  const stream = streamService({ ...repos, fetcher: media, log, direct: config.playbackMode === 'direct' });
  const account = accountService({ ...repos, config });
  const catalog = catalogService({ ...repos, cache });
  const library = libraryService({ ...repos, catalog });
  const lists = listService({ ...repos, cache, fetcher, config, log });
  lists.recover();
  return { config, log, db, repos, services: { account, catalog, library, lists, stream } };
}
