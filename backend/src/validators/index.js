import { z } from 'zod';
import { RATING_ORDER } from '../utils/ratings.js';
import { clean } from '../utils/text.js';

const text = (max, msg) => z.string({ error: msg }).max(max * 4, msg).transform((s) => clean(s, max)).refine((s) => s.length > 0, msg);
const email = z.string({ error: 'E-mail inválido.' }).trim().toLowerCase().max(254, 'E-mail inválido.').pipe(z.email('E-mail inválido.'));
const username = z.string({ error: 'Informe o usuário.' }).trim().toLowerCase().regex(/^[a-z0-9._-]{3,40}$/, 'O usuário precisa ter de 3 a 40 caracteres: letras sem acento, números, ponto, hífen ou _.');
const password = (msg) => z.string({ error: msg }).min(8, msg).max(200, 'A senha é longa demais.');
const role = z.enum(['client', 'admin']);
const hours = z.number().int().min(0).max(720);
const page = z.coerce.number().int().min(1).max(100000).default(1);
const limit = z.coerce.number().int().min(1).max(100).default(40);
const q = z.string().max(120).default('').transform((s) => clean(s, 120));
const sort = z.enum(['recentes', 'az', 'ano']).default('recentes');
const category = z.string().max(80).optional().transform((s) => s || undefined);
const sourceUrl = z.string({ error: 'Informe o link da lista.' }).trim().min(1, 'Informe o link da lista.').max(4000, 'O link é longo demais.');
const some = (o) => Object.values(o).some((v) => v !== undefined);

const profile = {
  name: text(20, 'Dê um nome ao perfil.'),
  color: z.string().regex(/^#[0-9a-f]{6}$/i, 'Cor inválida.'),
  kids: z.boolean(), maxRating: z.enum(RATING_ORDER), autoplay: z.boolean(),
};

export const V = {
  id: z.object({ id: z.string().min(1).max(64) }),
  register: z.object({ name: text(80, 'Informe seu nome.'), username, email, password: password('A senha precisa ter pelo menos 8 caracteres.') }),
  login: z.object({ login: z.string({ error: 'Informe o usuário.' }).trim().toLowerCase().min(1, 'Informe o usuário.').max(254, 'Usuário ou senha incorretos.'), password: z.string({ error: 'Informe a senha.' }).min(1, 'Informe a senha.').max(200, 'Usuário ou senha incorretos.') }),
  account: z.object({ name: text(80, 'Informe seu nome.'), email: email.nullable().optional(), username: username.optional() }),
  changePassword: z.object({ current: z.string().min(1, 'Informe a senha atual.').max(200), next: password('A nova senha precisa ter pelo menos 8 caracteres.') }),
  // Administração
  adminSettings: z.object({ openRegistration: z.boolean().optional() }),
  accounts: z.object({ q, page, limit }),
  accountCreate: z.object({ name: text(80, 'Informe o nome.'), username, email: email.nullable().optional(), password: password('A senha precisa ter pelo menos 8 caracteres.'), role: role.optional() }),
  accountUpdate: z.object({
    name: text(80, 'Informe o nome.').optional(), username: username.optional(), email: email.nullable().optional(), password: password('A senha precisa ter pelo menos 8 caracteres.').optional(),
    role: role.optional(), active: z.boolean().optional(),
  }).refine(some, 'Nenhuma alteração informada.'),
  mediaPart: z.object({ id: z.string().min(1).max(64), token: z.string().min(1).max(8000) }),
  profileCreate: z.object({ ...profile, kids: profile.kids.optional(), maxRating: profile.maxRating.optional(), autoplay: profile.autoplay.optional() }),
  profileUpdate: z.object(profile).partial(),
  source: z.object({ url: sourceUrl.optional(), name: text(80, 'Dê um nome à fonte.').optional(), refreshIntervalHours: hours.optional() }).refine(some, 'Nenhuma alteração informada.'),
  sourceCheck: z.object({ url: sourceUrl.optional() }),
  sourceState: z.object({ active: z.boolean({ error: 'Informe se a fonte fica ativa.' }) }),
  search: z.object({ q, field: z.enum(['todos', 'titulo', 'ator', 'diretor', 'genero', 'ano']).default('todos'), category, type: z.enum(['canal', 'filme', 'serie', 'curta']).optional(), sort, page, limit }),
  episodes: z.object({ season: z.union([z.literal('sem'), z.coerce.number().int().min(0).max(999)]).optional(), page, limit: z.coerce.number().int().min(1).max(100).default(100) }),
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
