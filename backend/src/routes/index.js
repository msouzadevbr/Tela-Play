import express, { Router } from 'express';
import { accountController } from '../controllers/accountController.js';
import { catalogController } from '../controllers/catalogController.js';
import { libraryController } from '../controllers/libraryController.js';
import { listController } from '../controllers/listController.js';
import { apiNotFound, limiter, ownProfile, requireAdmin, requireAuth, sameOrigin, validate, withProfile } from '../middlewares/index.js';
import { V } from '../validators/index.js';

export function apiRouter({ services, config, health }) {
  const { account } = services;
  const acc = accountController({ account, config });
  const cat = catalogController({ catalog: services.catalog, stream: services.stream, health });
  const lib = libraryController({ library: services.library, catalog: services.catalog });
  const lst = listController({ lists: services.lists, catalog: services.catalog });

  const small = express.json({ limit: '100kb' });
  const authLimit = limiter(15 * 60000, config.rateLimit.auth, 'Muitas tentativas. Aguarde alguns minutos.', { skipSuccessfulRequests: true });
  const importLimit = limiter(10 * 60000, config.rateLimit.imports, 'Muitas importações em pouco tempo. Aguarde alguns minutos.', { keyGenerator: (req) => req.user.id });
  const id = { params: V.id };

  const r = Router();
  r.use((req, res, next) => { res.setHeader('Cache-Control', 'no-store'); next(); });
  r.use(sameOrigin(config));

  // Vídeo e capas repassados pelo servidor. Têm limite próprio: um filme em HLS faz muitos pedidos pequenos.
  const m = Router({ mergeParams: true });
  m.use(requireAuth(account), limiter(60000, config.rateLimit.perMinute * 5, 'Muitas requisições. Aguarde um instante.', { keyGenerator: (req) => req.user.id }));
  m.get('/:id/play', validate(id), cat.play);
  m.get('/:id/play/:token', validate({ params: V.mediaPart }), cat.part);
  m.get('/:id/image', validate(id), cat.image);
  m.use(apiNotFound);
  r.use('/media', m);

  r.use(limiter(60000, config.rateLimit.perMinute, 'Muitas requisições. Aguarde um instante.'));

  r.get('/health', cat.health);
  r.get('/auth/options', acc.options);
  r.post('/auth/register', authLimit, small, validate({ body: V.register }), acc.register);
  r.post('/auth/login', authLimit, small, validate({ body: V.login }), acc.login);

  // Daqui em diante, tudo exige sessão.
  r.use(requireAuth(account));

  // Administração: as fontes, seus endereços e os clientes. A permissão é conferida antes de ler o corpo do pedido.
  const adm = Router();
  adm.use(requireAdmin, withProfile(account));
  adm.use(small);
  adm.get('/overview', lst.overview);
  adm.get('/settings', lst.settings);
  adm.patch('/settings', validate({ body: V.adminSettings }), lst.updateSettings);
  // A fonte única: ver, trocar, testar e sincronizar.
  adm.get('/source', lst.source);
  adm.put('/source', importLimit, validate({ body: V.source }), lst.save);
  adm.post('/source/check', importLimit, validate({ body: V.sourceCheck }), lst.check);
  adm.post('/source/sync', importLimit, lst.sync);
  // Fontes guardadas (de versões anteriores e a demonstração).
  adm.get('/sources', lst.all);
  adm.get('/sources/:id', validate(id), lst.get);
  adm.patch('/sources/:id', validate({ ...id, body: V.sourceState }), lst.update);
  adm.delete('/sources/:id', validate(id), lst.remove);
  adm.get('/sources/:id/contents', validate({ ...id, query: V.listContents }), lst.contents);
  adm.get('/sources/:id/imports', validate({ ...id, query: V.paging }), lst.listRuns);
  adm.get('/imports', validate({ query: V.paging }), lst.allRuns);
  adm.get('/imports/:id', validate(id), lst.run);
  adm.get('/users', validate({ query: V.accounts }), acc.accounts);
  adm.post('/users', validate({ body: V.accountCreate }), acc.createAccount);
  adm.patch('/users/:id', validate({ ...id, body: V.accountUpdate }), acc.updateAccess);
  adm.delete('/users/:id', validate(id), acc.removeAccount);
  adm.use(apiNotFound);
  r.use('/admin', adm);

  r.use(small);
  r.post('/auth/logout', acc.logout);
  r.get('/me', acc.me);
  r.patch('/me', validate({ body: V.account }), acc.update);
  r.put('/me/password', authLimit, validate({ body: V.changePassword }), acc.password);
  r.get('/me/sessions', acc.sessions);
  r.delete('/me/sessions', acc.endOthers);

  r.get('/profiles', acc.profiles);
  r.post('/profiles', validate({ body: V.profileCreate }), acc.createProfile);
  r.patch('/profiles/:id', validate({ ...id, body: V.profileUpdate }), acc.updateProfile);
  r.delete('/profiles/:id', validate(id), acc.removeProfile);

  const p = Router({ mergeParams: true });
  p.use(ownProfile(account));
  p.get('/my-list', lib.myList);
  p.put('/my-list/:contentId', lib.addToList);
  p.delete('/my-list/:contentId', lib.removeFromList);
  p.get('/progress', lib.progress);
  p.delete('/progress', lib.clearProgress);
  p.put('/progress/:contentId', validate({ body: V.progress }), lib.saveProgress);
  p.post('/progress/:contentId/hide', lib.hideProgress);
  p.get('/searches', lib.searches);
  p.post('/searches', validate({ body: V.term }), lib.addSearch);
  p.delete('/searches', lib.clearSearches);
  p.get('/notifications', lib.notifications);
  p.post('/notifications/read', lib.readNotifications);
  p.delete('/notifications/:id', lib.removeNotification);
  p.get('/support-requests', lib.requests);
  p.post('/support-requests', validate({ body: V.support }), lib.addRequest);
  r.use('/profiles/:profileId', p);

  r.use(withProfile(account));
  const list = validate({ query: V.search });
  r.get('/catalog', list, cat.search);
  r.get('/catalog/home', cat.home);
  r.get('/catalog/version', cat.version);
  r.get('/catalog/movies', list, cat.movies);
  r.get('/catalog/series', list, cat.series);
  r.get('/catalog/live-tv', list, cat.liveTv);
  r.get('/catalog/categories', validate({ query: V.categories }), cat.categories);
  r.get('/catalog/categories/:id', validate({ params: V.id }), cat.category);
  r.get('/catalog/series/:id/seasons', validate(id), cat.seasons);
  r.get('/catalog/series/:id/episodes', validate({ ...id, query: V.episodes }), cat.episodes);
  r.get('/catalog/episodes/:id', validate(id), cat.episode);
  r.get('/catalog/:id', validate(id), cat.get);
  r.get('/catalog/:id/similar', validate(id), cat.similar);
  r.get('/catalog/:id/next', validate(id), cat.next);
  r.get('/search', list, cat.search);
  r.get('/search/suggestions', validate({ query: V.suggestions }), cat.suggestions);
  r.get('/player/:id', validate(id), cat.player);

  r.use(apiNotFound);
  return r;
}
