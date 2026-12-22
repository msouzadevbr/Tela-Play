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
  let n = 0;
  return {
    ...container, app, close: () => container.db.close(),
    async user() {
      const agent = request.agent(app);
      const email = `u${++n}@teste.com`;
      const r = await agent.post('/api/auth/register').send({ name: 'Pessoa Teste', email, password: 'senha-forte' });
      if (r.status !== 201) throw new Error(JSON.stringify(r.body));
      const profile = (await agent.get('/api/profiles')).body.data[0];
      return { agent, email, id: r.body.data.id, profile };
    },
    async finish(agent, res) {
      if (res.status !== 202) throw new Error(`${res.status} ${JSON.stringify(res.body)}`);
      await container.services.lists.idle();
      return (await agent.get(`/api/imports/${res.body.data.run.id}`)).body.data;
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
