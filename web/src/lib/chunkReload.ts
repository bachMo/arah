const KEY = "arah:chunk-reload";

const CHUNK_ERROR =
  /dynamically imported module|Importing a module script failed|error loading dynamically imported module|Unable to preload CSS|Loading chunk .* failed/i;

export function isChunkError(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error ?? "");
  return CHUNK_ERROR.test(message);
}

/**
 * After a new deployment, a page opened earlier still points to old file
 * names. Reload once to fetch the new version; the guard avoids a loop if
 * the files are really missing.
 */
export function reloadForNewVersion(): boolean {
  try {
    const last = Number(sessionStorage.getItem(KEY) || 0);
    if (Date.now() - last < 30_000) return false;
    sessionStorage.setItem(KEY, String(Date.now()));
  } catch {
    // sessionStorage indisponible : on recharge quand même une fois
  }
  window.location.reload();
  return true;
}
