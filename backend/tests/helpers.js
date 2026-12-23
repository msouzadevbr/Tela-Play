import http from 'node:http';
import fs from 'node:fs';
import request from 'supertest';
import { loadConfig } from '../src/config/env.js';
import { createContainer } from '../src/container.js';
import { createApp } from '../src/app.js';

export const M3U = fs.readFileSync(new URL('./fixtures/lista.m3u', import.meta.url), 'utf8');

export function setup(env = {}, overrides) {
  const config = loadConfig({ NODE_ENV: 'test', DATABASE_FILE: ':memory:', LOG_LEVEL: 'silent', RATE_LIMIT_PER_MINUTE: '100000', RATE_LIMIT_AUTH: '1000', RATE_LIMIT_IMPORTS: '1000', REFRESH_COOLDOWN_SECONDS: '0', ...env });
  const container = createContainer(config, overrides);
  const app = createApp(container);
  let n = 0, server = null, text = '';
  return {
    ...container, app, async close() { container.db.close(); await server?.close(); },
    // Publica uma lista como faria a fonte de verdade: um servidor local entrega o texto, e o administrador define o endereço ou sincroniza.
    async publish(agent, list = M3U) {
      text = list;
      if (server) return this.finish(agent, await agent.post('/api/admin/source/sync'));
      server = await source((req, res) => res.end(text));
      config.link.devAllowPrivate.push(server.host);
      return this.finish(agent, await agent.put('/api/admin/source').send({ url: server.url('/lista.m3u') }));
    },
    // Conta de cliente (padrão) ou de administrador, já com a sessão aberta pelo login de verdade.
    async user(role = 'client') {
      const username = `${role}${++n}`, email = `u${n}@teste.com`, password = 'senha-forte';
      const { id } = await container.services.account.createAccount({ name: 'Pessoa Teste', username, email, password, role });
      const agent = request.agent(app);
      const r = await agent.post('/api/auth/login').send({ login: username, password });
      if (r.status !== 200) throw new Error(JSON.stringify(r.body));
      const profile = (await agent.get('/api/profiles')).body.data[0];
      return { agent, email, username, id, profile };
    },
    async finish(agent, res) {
      if (res.status !== 202) throw new Error(`${res.status} ${JSON.stringify(res.body)}`);
      await container.services.lists.idle();
      return (await agent.get(`/api/admin/imports/${res.body.data.run.id}`)).body.data;
    },
  };
}

// Servidor local que faz o papel da fonte externa.
export async function source(handler) {
  const server = http.createServer(handler);
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const host = `127.0.0.1:${server.address().port}`;
  return { host, url: (p) => `http://${host}${p}`, close: () => { server.closeAllConnections(); return new Promise((r) => server.close(r)); } };
}
