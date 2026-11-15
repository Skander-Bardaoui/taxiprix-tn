import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2'
import {
  ConfigurationError,
  InternalError,
  UnauthorizedError,
} from './errors.ts'
import { isRecord } from './records.ts'
import type { EstimateInsert, Tariffs, UserIdentity } from './types.ts'
import { parseTariffs } from './validation.ts'

const AUTH_OPTIONS = {
  auth: {
    persistSession: false,
    autoRefreshToken: false,
    detectSessionInUrl: false,
  },
} as const

function requiredEnv(name: string): string {
  const value = Deno.env.get(name)?.trim()
  if (value === undefined || value === '') {
    throw new ConfigurationError(
      `Configuration serveur manquante : ${name}.`,
      'server_configuration_error',
    )
  }
  return value
}

let cachedServiceClient: SupabaseClient | null = null

export function createServiceClient(): SupabaseClient {
  if (cachedServiceClient !== null) {
    return cachedServiceClient
  }
  cachedServiceClient = createClient(
    requiredEnv('SUPABASE_URL'),
    requiredEnv('SUPABASE_SERVICE_ROLE_KEY'),
    AUTH_OPTIONS,
  )
  return cachedServiceClient
}

function bearerToken(request: Request): string {
  const header = request.headers.get('authorization')
  if (header === null) {
    throw new UnauthorizedError()
  }
  const match = /^Bearer\s+(.+)$/i.exec(header.trim())
  const token = match?.[1]?.trim() ?? ''
  if (token === '') {
    throw new UnauthorizedError()
  }
  return token
}

export async function authenticateRequest(
  request: Request,
): Promise<UserIdentity> {
  const token = bearerToken(request)
  const client = createClient(
    requiredEnv('SUPABASE_URL'),
    requiredEnv('SUPABASE_ANON_KEY'),
    {
      ...AUTH_OPTIONS,
      global: { headers: { Authorization: `Bearer ${token}` } },
    },
  )

  const { data, error } = await client.auth.getUser(token)
  if (error !== null || data.user === null) {
    throw new UnauthorizedError()
  }
  return { id: data.user.id }
}

export async function checkRateLimit(
  userId: string,
  action: string,
  limit: number,
  windowSeconds: number,
): Promise<boolean> {
  const { data, error } = await createServiceClient().rpc(
    'consume_rate_limit',
    {
      p_user_id: userId,
      p_action: action,
      p_limit: limit,
      p_window_seconds: windowSeconds,
    },
  )
  if (error !== null) {
    throw new InternalError(
      'Le contrôle du débit est temporairement indisponible.',
    )
  }
  return data === true
}

export async function loadActiveTariffs(): Promise<Tariffs> {
  const { data, error } = await createServiceClient()
    .from('tariffs')
    .select(
      'currency, last_update, base_fare_millimes, step_millimes, step_meters, ' +
        'waiting_millimes_per_step, waiting_step_seconds, range_factor_min, ' +
        'range_factor_max, traffic_multipliers, surcharges',
    )
    .eq('active', true)
    .maybeSingle()

  if (error !== null || !isRecord(data)) {
    throw new ConfigurationError()
  }
  return parseTariffs(data)
}

export async function insertEstimate(
  estimate: EstimateInsert,
): Promise<string> {
  const { data, error } = await createServiceClient()
    .from('estimates')
    .insert(estimate)
    .select('id')
    .single()

  if (error !== null || !isRecord(data) || typeof data.id !== 'string') {
    throw new InternalError(
      "L'enregistrement de l'estimation a échoué. Veuillez réessayer.",
    )
  }
  return data.id
}
