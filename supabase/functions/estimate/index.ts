import { parseAllowedOrigins } from '../_shared/cors.ts'
import { errorResponse } from '../_shared/http.ts'
import { createOrsClient } from '../_shared/ors.ts'
import {
  authenticateRequest,
  checkRateLimit,
  insertEstimate,
  loadActiveTariffs,
} from '../_shared/supabase.ts'
import { createEstimateHandler } from './handler.ts'

const ors = createOrsClient(Deno.env.get('ORS_API_KEY'))

Deno.serve(async (request: Request): Promise<Response> => {
  try {
    const allowedOrigins = parseAllowedOrigins(
      Deno.env.get('ALLOWED_ORIGINS'),
    )
    const handler = createEstimateHandler({
      authenticate: authenticateRequest,
      consumeRateLimit: checkRateLimit,
      loadTariffs: loadActiveTariffs,
      route: ors.route,
      saveEstimate: insertEstimate,
      allowedOrigins,
    })
    return await handler(request)
  } catch (error) {
    return errorResponse(request, error, [])
  }
})
