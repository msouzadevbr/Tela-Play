// Erro esperado, com mensagem segura para o usuário final.
export class AppError extends Error {
  constructor(status, code, message, details) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}
export const badRequest = (code, message, details) => new AppError(400, code, message, details);
export const unauthorized = (message = 'Sessão expirada. Entre novamente.') => new AppError(401, 'NAO_AUTENTICADO', message);
export const forbidden = (code, message) => new AppError(403, code, message);
export const notFound = (message = 'Registro não encontrado.') => new AppError(404, 'NAO_ENCONTRADO', message);
export const conflict = (code, message, details) => new AppError(409, code, message, details);
export const unprocessable = (code, message, details) => new AppError(422, code, message, details);
export const tooMany = (code, message) => new AppError(429, code, message);
