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
import { libraryService } from './services/libraryService.js';
import { createLinkFetcher } from './services/linkFetcher.js';
import { listService } from './services/listService.js';

export function createContainer(config, overrides = {}) {
  const log = overrides.log || createLogger(config.logLevel);
  const db = openDatabase(config.databaseFile);
  const applied = migrate(db);
  if (applied.length) log.info({ event: 'db.migrated', applied }, 'migrations aplicadas');
  const repos = { accounts: accountRepository(db), contents: contentRepository(db), lists: listRepository(db), library: libraryRepository(db) };
  seedDemoCatalog({ ...repos, base: config.demoMediaBase });
  const fetcher = overrides.fetcher || createLinkFetcher(config.link);
  const account = accountService({ ...repos, config });
  const catalog = catalogService(repos);
  const library = libraryService({ ...repos, catalog });
  const lists = listService({ ...repos, fetcher, config, log });
  lists.recover();
  return { config, log, db, repos, services: { account, catalog, library, lists } };
}
