export class HttpError extends Error {
    constructor({ status, title, detail, code, errors }) {
      super(detail);
      this.name = "HttpError";
      this.status = status;
      this.title = title;
      this.detail = detail;
      this.code = code;
      this.errors = errors;
    }
  }
  
  export function sendProblem(res, { status, title, detail, code, errors }) {
    if (status === 401) {
      res.set("WWW-Authenticate", "Bearer");
    }
    res.status(status).type("application/problem+json").json({
      type: "about:blank",
      title,
      status,
      detail,
      code,
      ...(errors ? { errors } : {}),
    });
    }
    export function noContentError() {
        return new HttpError({
            status: 204,
            title: 'No Content',
            detail: 'No content founded',
            code: 'NO_CONTENT'
        });
    }
    export function validationError(errors) {
        return new HttpError({
            status: 400,
            title: 'Bad Request',
            detail: 'One or more request fields are invalid.',
            code: 'VALIDATION_ERROR',
            errors: errors
        });
    }
    export function unauthorizedError() {
        return new HttpError({
            status: 401,
            title: 'Unauthorized',
            detail: 'Authentication required.',
            code: 'UNAUTHORIZED'
        });
    }
    export function forbiddenError() {
        return new HttpError({
            status: 403,
            title: 'Forbidden',
            detail: 'Access denied.',
            code: 'FORBIDDEN'
        });
    }
    export function notFoundError() {
        return new HttpError({
            status: 404,
            title: 'Not Found',
            detail: 'Resource not found.',
            code: 'NOT_FOUND'
        });
    }
    export function internalServerError(error) {
        return new HttpError({
            status: 500,
            title: 'Internal Server Error',
            detail: error.message,
            code: 'INTERNAL_SERVER_ERROR'
        });
    }
    export function upstreamError(error) {
        return new HttpError({
            status: 502,
            title: 'Bad Gateway',
            detail: error.message,
            code: 'UPSTREAM_ERROR'
        });
    }


