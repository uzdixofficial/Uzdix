export class HttpError extends Error {
  /** @param {number} status @param {string} code @param {string} message Arabic message shown to the user */
  constructor(status, code, message, fields) {
    super(message);
    this.status = status;
    this.code = code;
    this.fields = fields;
  }
}
export const notFound = (message = 'العنصر المطلوب غير موجود') => new HttpError(404, 'not_found', message);
export const invalid = (message, fields) => new HttpError(422, 'invalid', message, fields);
