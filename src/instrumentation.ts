/**
 * Applies the tracked database migrations once per server process.
 *
 * Next.js calls `register` when a server instance starts, so a deployment never
 * serves a request against an old schema. The migrator is idempotent: it reads
 * `__drizzle_migrations` and skips files that are already applied. A failure is
 * logged and does not stop the server, because the cause is a database or
 * credentials problem that the health of the whole app cannot fix.
 */
let migrationRun: Promise<void> | undefined;

export async function register(): Promise<void> {
  // Only the Node.js runtime can open the libSQL connection.
  if (process.env.NEXT_RUNTIME !== 'nodejs') return;
  if (process.env.NEXT_PHASE === 'phase-production-build') return;

  migrationRun ??= applyMigrations();
  await migrationRun;
}

async function applyMigrations(): Promise<void> {
  const { db } = await import('./db/client');
  const { runMigrations } = await import('./db/migrate');

  try {
    await runMigrations(db);
  } catch (error) {
    console.error(
      '[db] Migration failed:',
      error instanceof Error ? error.message : error,
    );
  }
}
