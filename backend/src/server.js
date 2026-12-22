import { loadEnvFile } from './config/loadEnvFile.js';
import { loadConfig } from './config/env.js';
import { createApp } from './app.js';
import { createContainer } from './container.js';
import { ensureTestAccount } from './services/testAccount.js';

loadEnvFile();
let config;
try { config = loadConfig(); } catch (e) { console.error(e.message); process.exit(1); }

const container = createContainer(config);
const { log, db, services } = container;
if (await ensureTestAccount({ accounts: container.repos.accounts, enabled: config.testAccount, log })) log.warn({ event: 'test-account.enabled' }, 'conta de teste ativa (acesso público no README); use NODE_ENV=production ao publicar');
const server = createApp(container).listen(config.port, config.host, (err) => {
  if (err) { log.fatal({ event: 'server.error', code: err.code }, err.code === 'EADDRINUSE' ? `a porta ${config.port} já está em uso` : 'falha ao iniciar'); process.exit(1); }
  log.info({ event: 'server.start', env: config.env }, `Tela Play em http://${config.host}:${config.port}`);
});

const minute = setInterval(() => { try { services.lists.refreshDue(); } catch (err) { log.error({ err }, 'falha na atualização automática'); } }, 60000);
const hour = setInterval(() => services.account.purgeSessions(), 3600000);

let closing = false;
async function shutdown(signal) {
  if (closing) return;
  closing = true;
  log.info({ event: 'server.stop', signal }, 'encerrando');
  clearInterval(minute); clearInterval(hour);
  services.lists.stop();
  server.close();
  server.closeIdleConnections();
  // Espera o processamento atual por até 10 s; o que sobrar é marcado como interrompido no próximo início.
  await Promise.race([services.lists.drain(), new Promise((r) => setTimeout(r, 10000))]);
  db.close();
  process.exit(0);
}
process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('unhandledRejection', (err) => log.error({ event: 'unhandledRejection', err }, 'promessa rejeitada'));
