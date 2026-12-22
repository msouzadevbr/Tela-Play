import { ApiError } from './http.js';

// Lê o arquivo como texto. Listas antigas costumam vir em Latin-1; nesse caso, os acentos são convertidos.
export async function readListFile(file, maxMb) {
  if (file.size > maxMb * 1048576) throw new ApiError(`O arquivo passa do limite de ${maxMb} MB.`, { code: 'ARQUIVO_GRANDE' });
  let buf;
  try { buf = await file.arrayBuffer(); } catch { throw new ApiError('Não foi possível ler o arquivo escolhido.', { code: 'ARQUIVO_ILEGIVEL' }); }
  try { return new TextDecoder('utf-8', { fatal: true }).decode(buf); } catch { return new TextDecoder('windows-1252').decode(buf); }
}
