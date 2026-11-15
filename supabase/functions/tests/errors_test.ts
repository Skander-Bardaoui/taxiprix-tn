import {
  InternalError,
  UpstreamTimeoutError,
  ValidationError,
  toErrorResponse,
} from '../_shared/errors.ts'
import { assertEquals } from './asserts.ts'

Deno.test('maps application errors to French HTTP responses', () => {
  assertEquals(toErrorResponse(new ValidationError('Requête invalide.')), {
    status: 422,
    body: { detail: 'Requête invalide.', code: 'invalid_request' },
  })
  assertEquals(
    toErrorResponse(new UpstreamTimeoutError('Délai dépassé.')),
    {
      status: 504,
      body: { detail: 'Délai dépassé.', code: 'upstream_timeout' },
    },
  )
  assertEquals(toErrorResponse(new InternalError()), {
    status: 500,
    body: {
      detail: 'Une erreur inattendue est survenue.',
      code: 'internal_error',
    },
  })
})

Deno.test('hides unexpected errors behind a generic message', () => {
  assertEquals(toErrorResponse(new Error('secret details')), {
    status: 500,
    body: {
      detail: 'Une erreur inattendue est survenue. Veuillez réessayer.',
      code: 'internal_error',
    },
  })
})
