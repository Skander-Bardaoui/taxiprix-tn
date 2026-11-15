import { createClient, type Session, type SupabaseClient } from '@supabase/supabase-js'

import { ApiError, isAbortError } from './errors'

export interface SupabaseConfig {
  readonly url: string
  readonly anonKey: string
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function decodeJwtRole(token: string): string | null {
  const segments = token.split('.')
  const payloadSegment = segments[1]

  if (segments.length !== 3 || payloadSegment === undefined) {
    return null
  }

  try {
    const normalized = payloadSegment.replace(/-/g, '+').replace(/_/g, '/')
    const padded = normalized.padEnd(Math.ceil(normalized.length / 4) * 4, '=')
    const parsed: unknown = JSON.parse(atob(padded))

    if (isRecord(parsed) && typeof parsed.role === 'string') {
      return parsed.role
    }
  } catch {
    return null
  }

  return null
}

function readConfig(): SupabaseConfig {
  const rawUrl = import.meta.env.VITE_SUPABASE_URL
  const rawKey = import.meta.env.VITE_SUPABASE_ANON_KEY
  const url = typeof rawUrl === 'string' ? rawUrl.trim() : ''
  const anonKey = typeof rawKey === 'string' ? rawKey.trim() : ''

  if (!url || !anonKey) {
    throw new ApiError(
      'La configuration Supabase est absente. Renseignez VITE_SUPABASE_URL et VITE_SUPABASE_ANON_KEY dans le fichier .env du frontend.',
      null,
      'missing_supabase_config',
    )
  }

  let parsedUrl: URL
  try {
    parsedUrl = new URL(url)
  } catch {
    throw new ApiError(
      "L'adresse Supabase configurée est invalide. Vérifiez VITE_SUPABASE_URL.",
      null,
      'invalid_supabase_url',
    )
  }

  if (parsedUrl.protocol !== 'https:' && parsedUrl.protocol !== 'http:') {
    throw new ApiError(
      "L'adresse Supabase doit utiliser le protocole http ou https.",
      null,
      'invalid_supabase_url',
    )
  }

  const isLocalHost =
    parsedUrl.hostname === 'localhost' ||
    parsedUrl.hostname === '127.0.0.1' ||
    parsedUrl.hostname === '[::1]'

  if (parsedUrl.protocol === 'http:' && !isLocalHost) {
    throw new ApiError(
      "L'adresse Supabase distante doit utiliser HTTPS.",
      null,
      'insecure_supabase_url',
    )
  }

  if (
    parsedUrl.pathname !== '/' ||
    parsedUrl.search !== '' ||
    parsedUrl.hash !== '' ||
    parsedUrl.username !== '' ||
    parsedUrl.password !== ''
  ) {
    throw new ApiError(
      "L'adresse Supabase doit être une origine sans chemin, sans paramètre et sans identifiant. Vérifiez VITE_SUPABASE_URL.",
      null,
      'invalid_supabase_url',
    )
  }

  if (decodeJwtRole(anonKey) === 'service_role') {
    throw new ApiError(
      'La clé Supabase fournie est une clé service_role. Utilisez uniquement la clé anon publique dans le frontend.',
      null,
      'forbidden_supabase_key',
    )
  }

  return {
    url: parsedUrl.origin,
    anonKey,
  }
}

let cachedConfig: SupabaseConfig | null = null

export function getSupabaseConfig(): SupabaseConfig {
  cachedConfig ??= readConfig()
  return cachedConfig
}

let client: SupabaseClient | null = null

export function getSupabaseClient(): SupabaseClient {
  if (client === null) {
    const config = getSupabaseConfig()
    client = createClient(config.url, config.anonKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: false,
        storageKey: 'taxiprix:supabase-session',
      },
    })
  }

  return client
}

function anonymousSignInError(error: unknown): ApiError {
  const details: Record<string, unknown> = isRecord(error) ? error : {}
  const code = typeof details.code === 'string' ? details.code : null
  const message = typeof details.message === 'string' ? details.message : ''
  const status = typeof details.status === 'number' ? details.status : null

  if (
    code === 'anonymous_provider_disabled' ||
    /anonymous sign-?ins? (are|is) disabled/i.test(message)
  ) {
    return new ApiError(
      'La connexion anonyme est désactivée sur ce projet Supabase. Activez-la dans Authentication, puis réessayez.',
      503,
      code ?? 'anonymous_provider_disabled',
    )
  }

  if (status === 429 || code === 'over_request_rate_limit') {
    return new ApiError(
      'Trop de tentatives de connexion. Patientez quelques minutes avant de réessayer.',
      429,
      code ?? 'auth_rate_limited',
    )
  }

  return new ApiError(
    'Impossible d’ouvrir une session. Vérifiez la configuration Supabase, puis réessayez.',
    503,
    code ?? 'anonymous_sign_in_failed',
  )
}

async function signInAnonymously(supabase: SupabaseClient): Promise<Session> {
  let result: Awaited<ReturnType<SupabaseClient['auth']['signInAnonymously']>>

  try {
    result = await supabase.auth.signInAnonymously()
  } catch (error) {
    if (isAbortError(error)) {
      throw error
    }
    throw new ApiError(
      'Impossible de joindre Supabase. Vérifiez votre connexion, puis réessayez.',
      null,
      'network_error',
    )
  }

  if (result.error !== null || result.data.session === null) {
    throw anonymousSignInError(result.error)
  }

  return result.data.session
}

let pendingSignIn: Promise<Session> | null = null

export async function ensureSession(): Promise<Session> {
  const supabase = getSupabaseClient()
  let session: Session | null = null

  try {
    const result = await supabase.auth.getSession()
    session = result.data.session
  } catch {
    session = null
  }

  if (session !== null) {
    return session
  }

  pendingSignIn ??= signInAnonymously(supabase).finally(() => {
    pendingSignIn = null
  })

  return pendingSignIn
}

export async function getAccessToken(): Promise<string> {
  const session = await ensureSession()
  return session.access_token
}

export function getFunctionsUrl(functionName: 'geocode' | 'estimate'): string {
  return `${getSupabaseConfig().url}/functions/v1/${functionName}`
}
