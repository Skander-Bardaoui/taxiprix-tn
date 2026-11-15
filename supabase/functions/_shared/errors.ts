export interface ErrorBody {
  readonly detail: string
  readonly code: string
}

export class AppError extends Error {
  readonly status: number
  readonly code: string

  constructor(status: number, code: string, message: string) {
    super(message)
    this.name = new.target.name
    this.status = status
    this.code = code
  }
}

export class ValidationError extends AppError {
  constructor(message: string, code = 'invalid_request') {
    super(422, code, message)
  }
}

export class BadRequestError extends AppError {
  constructor(message: string, code = 'invalid_request') {
    super(400, code, message)
  }
}

export class UnauthorizedError extends AppError {
  constructor(message = 'Authentification requise.') {
    super(401, 'unauthorized', message)
  }
}

export class ForbiddenError extends AppError {
  constructor(message = 'Cette origine n’est pas autorisée.') {
    super(403, 'forbidden', message)
  }
}

export class MethodNotAllowedError extends AppError {
  constructor(message = 'Méthode HTTP non autorisée.') {
    super(405, 'method_not_allowed', message)
  }
}

export class PayloadTooLargeError extends AppError {
  constructor(message = 'La requête est trop volumineuse.') {
    super(413, 'payload_too_large', message)
  }
}

export class RateLimitError extends AppError {
  constructor(
    message = 'Trop de requêtes. Veuillez patienter avant de réessayer.',
  ) {
    super(429, 'rate_limit_exceeded', message)
  }
}

export class RouteNotFoundError extends AppError {
  constructor(
    message = 'Aucun itinéraire n’a été trouvé entre le départ et la destination.',
  ) {
    super(422, 'route_not_found', message)
  }
}

export class UpstreamTimeoutError extends AppError {
  constructor(message: string) {
    super(504, 'upstream_timeout', message)
  }
}

export class UpstreamQuotaError extends AppError {
  constructor(message: string) {
    super(503, 'upstream_quota_exceeded', message)
  }
}

export class UpstreamUnavailableError extends AppError {
  constructor(message: string) {
    super(502, 'upstream_unavailable', message)
  }
}

export class UpstreamInvalidResponseError extends AppError {
  constructor(message: string) {
    super(502, 'upstream_invalid_response', message)
  }
}

export class UpstreamAuthenticationError extends AppError {
  constructor(message: string) {
    super(503, 'upstream_authentication_failed', message)
  }
}

export class ConfigurationError extends AppError {
  constructor(
    message = 'Configuration tarifaire indisponible.',
    code = 'tariff_configuration_error',
  ) {
    super(503, code, message)
  }
}

export class CorsConfigurationError extends AppError {
  constructor(message = 'Configuration CORS indisponible.') {
    super(503, 'cors_configuration_error', message)
  }
}

export class InternalError extends AppError {
  constructor(message = 'Une erreur inattendue est survenue.') {
    super(500, 'internal_error', message)
  }
}

export function toErrorResponse(error: unknown): {
  readonly status: number
  readonly body: ErrorBody
} {
  if (error instanceof AppError) {
    return {
      status: error.status,
      body: { detail: error.message, code: error.code },
    }
  }

  return {
    status: 500,
    body: {
      detail: 'Une erreur inattendue est survenue. Veuillez réessayer.',
      code: 'internal_error',
    },
  }
}
