export class HttpError extends Error {
  constructor(public statusCode: number, public code: string, message: string) { super(message); }
}
export const bad = (code: string, m: string) => new HttpError(400, code, m);
export const notFound = (m = "We couldn't find that.") => new HttpError(404, "not_found", m);
export const conflict = (code: string, m: string) => new HttpError(409, code, m);
