class HttpError extends Error {
  constructor(status, code, detail) {
    super(detail || code);
    this.status = status;
    this.code = code;
  }
}

module.exports = {
  HttpError,
  badRequest: detail => new HttpError(400, 'bad_request', detail),
  unauthorized: () => new HttpError(401, 'unauthorized'),
  forbidden: () => new HttpError(403, 'forbidden'),
  notFound: what => new HttpError(404, 'not_found', what && `${what} not found`),
  conflict: detail => new HttpError(409, 'conflict', detail),
  paymentRequired: detail => new HttpError(402, 'plan_limit', detail),
};
