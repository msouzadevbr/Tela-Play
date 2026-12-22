import express, { Router } from 'express';
import { accountController } from '../controllers/accountController.js';
import { catalogController } from '../controllers/catalogController.js';
import { libraryController } from '../controllers/libraryController.js';
import { listController } from '../controllers/listController.js';
import { apiNotFound, limiter, ownProfile, requireAuth, sameOrigin, validate, withProfile } from '../middlewares/index.js';
import { V } from '../validators/index.js';

export function apiRouter({ services, config, health }) {
  const { account } = services;
  const acc = accountController({ account, config });
  const cat = catalogController({ catalog: services.catalog, health });
  const lib = libraryController({ library: services.library, catalog: services.catalog });
  const lst = listController({ lists: services.lists, catalog: services.catalog });

  const small = express.json({ limit: '100kb' });
  // JSON escapa quebras de linha e aspas, por isso o corpo pode ser maior que a lista em si.
  const big = express.json({ limit: Math.ceil(config.maxListBytes * 1.25) + 4096 });
  const authLimit = limiter(15 * 60000, config.rateLimit.auth, 'Muitas tentativas. Aguarde alguns minutos.', { skipSuccessfulRequests: true });
  const importLimit = limiter(10 * 60000, config.rateLimit.imports, 'Muitos envios em pouco tempo. Aguarde alguns minutos.', { keyGenerator: (req) => req.user.id });
  const id = { params: V.id };

  const r = Router();
  r.use(limiter(60000, config.rateLimit.perMinute, 'Muitas requisições. Aguarde um instante.'));
  r.use((req, res, next) => { res.setHeader('Cache-Control', 'no-store'); next(); });
  r.use(sameOrigin(config));

  r.get('/health', cat.health);
  r.post('/auth/register', authLimit, small, validate({ body: V.register }), acc.register);
  r.post('/auth/login', authLimit, small, validate({ body: V.login }), acc.login);

  // Daqui em diante, tudo exige sessão.
  r.use(requireAuth(account));

  // Listas grandes: a autenticação e os limites vêm antes da leitura do corpo.
  r.post('/lists/upload', withProfile(account), importLimit, big, validate({ body: V.upload }), lst.upload);
  r.post('/lists/:id/process', withProfile(account), importLimit, big, validate({ ...id, body: V.process }), lst.process);

  r.use(small);
  r.post('/auth/logout', acc.logout);
  r.get('/me', acc.me);
  r.patch('/me', validate({ body: V.account }), acc.update);
  r.put('/me/password', authLimit, validate({ body: V.changePassword }), acc.password);
  r.get('/me/sessions', acc.sessions);
  r.delete('/me/sessions', acc.endOthers);
  r.get('/settings', acc.settings);
  r.patch('/settings', validate({ body: V.settings }), acc.updateSettings);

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
  r.post('/lists/link', importLimit, validate({ body: V.link }), lst.link);
  r.get('/lists', lst.all);
  r.get('/lists/:id', validate(id), lst.get);
  r.patch('/lists/:id', validate({ ...id, body: V.listUpdate }), lst.update);
  r.delete('/lists/:id', validate(id), lst.remove);
  r.get('/lists/:id/contents', validate({ ...id, query: V.listContents }), lst.contents);
  r.get('/lists/:id/imports', validate({ ...id, query: V.paging }), lst.listRuns);
  r.get('/imports', validate({ query: V.paging }), lst.allRuns);
  r.get('/imports/:id', validate(id), lst.run);

  r.get('/home', cat.home);
  r.get('/contents', validate({ query: V.search }), cat.search);
  r.get('/contents/suggestions', validate({ query: V.suggestions }), cat.suggestions);
  r.get('/contents/:id', validate(id), cat.get);
  r.get('/contents/:id/similar', validate(id), cat.similar);
  r.get('/contents/:id/next', validate(id), cat.next);
  r.get('/categories', validate({ query: V.categories }), cat.categories);
  r.get('/categories/:id', validate({ params: V.id }), cat.category);
  r.get('/stats', cat.stats);

  r.use(apiNotFound);
  return r;
}
