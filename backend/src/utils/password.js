import { randomBytes, scrypt as scryptCb, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

const scrypt = promisify(scryptCb);
const COST = { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };

export async function hashPassword(password) {
  const salt = randomBytes(16);
  const key = await scrypt(password.normalize('NFKC'), salt, 32, COST);
  return `scrypt$${COST.N}$${salt.toString('base64')}$${key.toString('base64')}`;
}

const DUMMY = await hashPassword(randomBytes(16).toString('hex'));
export async function verifyPassword(password, stored) {
  // Conta inexistente: faz o mesmo trabalho, para o tempo de resposta não revelar quais e-mails existem.
  const valid = stored?.startsWith('scrypt$');
  const [, n, salt, key] = (valid ? stored : DUMMY).split('$');
  const expected = Buffer.from(key, 'base64');
  const got = await scrypt(password.normalize('NFKC'), Buffer.from(salt, 'base64'), expected.length, { ...COST, N: Number(n) });
  return timingSafeEqual(got, expected) && valid;
}
