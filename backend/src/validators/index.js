import { z } from 'zod';
import { RATING_ORDER } from '../utils/ratings.js';
import { clean } from '../utils/text.js';

const text = (max, msg) => z.string({ error: msg }).max(max * 4, msg).transform((s) => clean(s, max)).refine((s) => s.length > 0, msg);
const email = z.string({ error: 'E-mail inválido.' }).trim().toLowerCase().max(254, 'E-mail inválido.').pipe(z.email('E-mail inválido.'));
const password = (msg) => z.string({ error: msg }).min(8, msg).max(200, 'A senha é longa demais.');
const hours = z.number().int().min(0).max(720);
const page = z.coerce.number().int().min(1).max(100000).default(1);
const limit = z.coerce.number().int().min(1).max(100).default(40);
const q = z.string().max(120).default('').transform((s) => clean(s, 120));
const sort = z.enum(['recentes', 'az', 'ano']).default('recentes');
const category = z.string().max(80).optional().transform((s) => s || undefined);
const content = z.string({ error: 'Envie o conteúdo da lista.' }).refine((s) => s.trim().length > 0, 'A lista está vazia.');

const profile = {
  name: text(20, 'Dê um nome ao perfil.'),
  color: z.string().regex(/^#[0-9a-f]{6}$/i, 'Cor inválida.'),
  kids: z.boolean(), maxRating: z.enum(RATING_ORDER), autoplay: z.boolean(),
};

export const V = {
  id: z.object({ id: z.string().min(1).max(64) }),
  register: z.object({ name: text(80, 'Informe seu nome.'), email, password: password('A senha precisa ter pelo menos 8 caracteres.') }),
  login: z.object({ email, password: z.string({ error: 'Informe a senha.' }).min(1, 'Informe a senha.').max(200, 'E-mail ou senha incorretos.') }),
  account: z.object({ name: text(80, 'Informe seu nome.'), email }),
  changePassword: z.object({ current: z.string().min(1, 'Informe a senha atual.').max(200), next: password('A nova senha precisa ter pelo menos 8 caracteres.') }),
  settings: z.object({ showDemoCatalog: z.boolean().optional(), defaultRefreshHours: hours.optional() }),
  profileCreate: z.object({ ...profile, kids: profile.kids.optional(), maxRating: profile.maxRating.optional(), autoplay: profile.autoplay.optional() }),
  profileUpdate: z.object(profile).partial(),
  upload: z.object({ name: z.string().max(200).optional().transform((s) => clean(s, 80)), fileName: z.string().max(255).optional().transform((s) => clean(s, 255)), content }),
  link: z.object({
    name: z.string().max(200).optional().transform((s) => clean(s, 80)),
    url: z.string({ error: 'Informe o link da lista.' }).trim().min(1, 'Informe o link da lista.').max(4000, 'O link é longo demais.'),
    refreshIntervalHours: hours.optional(),
  }),
  listUpdate: z.object({
    name: text(80, 'Dê um nome à lista.').optional(), active: z.boolean().optional(), url: z.string().trim().min(1).max(4000).optional(), refreshIntervalHours: hours.optional(),
  }).refine((o) => Object.values(o).some((v) => v !== undefined), 'Nenhuma alteração informada.'),
  process: z.object({ content: content.optional(), fileName: z.string().max(255).optional().transform((s) => clean(s, 255) || undefined) }),
  search: z.object({ q, field: z.enum(['todos', 'titulo', 'ator', 'diretor', 'genero', 'ano']).default('todos'), category, type: z.enum(['canal', 'filme', 'serie', 'curta']).optional(), sort, page, limit }),
  categories: z.object({ type: z.enum(['canal', 'filme', 'serie', 'curta']).optional() }),
  listContents: z.object({ q, category, sort, page, limit }),
  suggestions: z.object({ q: q.refine((s) => s.length >= 2, 'Digite ao menos 2 caracteres.') }),
  paging: z.object({ page, limit }),
  progress: z.object({ position: z.number().min(0).max(1e6), duration: z.number().gt(0).max(1e6) }),
  term: z.object({ term: text(120, 'Informe o termo.') }),
  support: z.object({
    category: text(60, 'Escolha a categoria.'), subject: text(120, 'Informe o assunto.'),
    description: z.string().trim().min(10, 'Descreva o problema (mínimo de 10 caracteres).').max(5000), email, context: text(60, 'Contexto inválido.'),
  }),
};
