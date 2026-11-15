/**
 * Legacy data migration report.
 *
 * The audited previous application had no database and no persisted estimates
 * or trips, so there is nothing to import. Older exports, if they appear, are
 * archived as CSV/JSON instead of being inserted into Supabase: legacy rows
 * have no Supabase user identity, and attaching them to an arbitrary user would
 * either leak data or bypass RLS.
 *
 * Set LEGACY_EXPORT_DIR to archive an external export. The archive is written to
 * MIGRATION_ARCHIVE_DIR (default: migration-archive) with a SHA-256 manifest.
 * This script never writes to Supabase. A future import must use the service
 * role server-side and an explicit service-user mapping.
 */

interface ArchivedFile {
  readonly path: string
  readonly bytes: number
  readonly sha256: string
  readonly legacy_rows: number | null
}

interface MigrationManifest {
  readonly generated_at: string
  readonly status: 'no_legacy_data' | 'archived'
  readonly legacy_export_dir: string
  readonly archive_dir: string
  readonly files: readonly ArchivedFile[]
  readonly legacy_rows: number
  readonly supabase_writes: 0
  readonly policy: string
  readonly note: string
}

const exportDir = Deno.env.get('LEGACY_EXPORT_DIR') ?? 'legacy-export'
const archiveDir = Deno.env.get('MIGRATION_ARCHIVE_DIR') ?? 'migration-archive'
const policy =
  'Archive-only: no direct insert into Supabase, so RLS and user ownership remain intact.'

async function pathExists(path: string): Promise<boolean> {
  try {
    await Deno.stat(path)
    return true
  } catch (error) {
    if (error instanceof Deno.errors.NotFound) {
      return false
    }
    throw error
  }
}

async function listFiles(directory: string, prefix = ''): Promise<string[]> {
  const files: string[] = []
  for await (const entry of Deno.readDir(directory)) {
    const relativePath = prefix === '' ? entry.name : `${prefix}/${entry.name}`
    if (entry.isDirectory) {
      files.push(...(await listFiles(`${directory}/${entry.name}`, relativePath)))
    } else if (entry.isFile) {
      files.push(relativePath)
    }
  }
  return files.sort()
}

async function sha256Hex(bytes: Uint8Array): Promise<string> {
  const data = new Uint8Array(bytes.byteLength)
  data.set(bytes)
  const digest = await crypto.subtle.digest('SHA-256', data)
  return Array.from(new Uint8Array(digest))
    .map((value) => value.toString(16).padStart(2, '0'))
    .join('')
}

function countCsvRows(content: string): number {
  const lines = content
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0)
  return Math.max(lines.length - 1, 0)
}

function countJsonRows(content: string): number | null {
  try {
    const parsed: unknown = JSON.parse(content)
    return Array.isArray(parsed) ? parsed.length : null
  } catch {
    return null
  }
}

function countLegacyRows(path: string, content: string): number | null {
  const lowerPath = path.toLowerCase()
  if (lowerPath.endsWith('.csv')) {
    return countCsvRows(content)
  }
  if (lowerPath.endsWith('.json')) {
    return countJsonRows(content)
  }
  return null
}

async function archiveFiles(): Promise<ArchivedFile[]> {
  const relativePaths = await listFiles(exportDir)
  const archived: ArchivedFile[] = []

  for (const relativePath of relativePaths) {
    const sourcePath = `${exportDir}/${relativePath}`
    const targetPath = `${archiveDir}/${relativePath}`
    const bytes = await Deno.readFile(sourcePath)
    const content = new TextDecoder().decode(bytes)

    await Deno.mkdir(targetPath.slice(0, targetPath.lastIndexOf('/')), {
      recursive: true,
    })
    await Deno.writeFile(targetPath, bytes)

    archived.push({
      path: relativePath,
      bytes: bytes.byteLength,
      sha256: await sha256Hex(bytes),
      legacy_rows: countLegacyRows(relativePath, content),
    })
  }

  return archived
}

async function main(): Promise<void> {
  const hasLegacyExport = await pathExists(exportDir)
  await Deno.mkdir(archiveDir, { recursive: true })

  const files = hasLegacyExport ? await archiveFiles() : []
  const legacyRows = files.reduce(
    (total, file) => total + (file.legacy_rows ?? 0),
    0,
  )
  const manifest: MigrationManifest = {
    generated_at: new Date().toISOString(),
    status: hasLegacyExport ? 'archived' : 'no_legacy_data',
    legacy_export_dir: exportDir,
    archive_dir: archiveDir,
    files,
    legacy_rows: legacyRows,
    supabase_writes: 0,
    policy,
    note: hasLegacyExport
      ? 'Export archived. No Supabase insert was attempted because legacy users have no Supabase identity.'
      : 'The audited previous application had no database. No legacy estimates or trips exist to migrate.',
  }

  await Deno.writeTextFile(
    `${archiveDir}/manifest.json`,
    `${JSON.stringify(manifest, null, 2)}\n`,
  )
  console.log(
    `Migration: ${manifest.status}, ${files.length} file(s), ${legacyRows} legacy row(s), 0 Supabase write(s).`,
  )
}

await main()
