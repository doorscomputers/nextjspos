import * as Updates from 'expo-updates';

const wait = (ms: number) => new Promise<'timeout'>((r) => setTimeout(() => r('timeout'), ms));

/**
 * Automatic app update (EAS Update, channel "production").
 * On start: if a newer version was published, download it and restart into it at once,
 * before any screen opens. Counts are in the phone database, so nothing is lost.
 * Offline / slow signal: gives up after a few seconds and opens the installed version
 * (a download that finishes later is used on the next start).
 */
export async function applyUpdateOnStart(): Promise<void> {
  if (__DEV__ || !Updates.isEnabled) return;
  try {
    const check = await Promise.race([Updates.checkForUpdateAsync(), wait(8000)]);
    if (check === 'timeout' || !check.isAvailable) return;
    const fetched = await Promise.race([Updates.fetchUpdateAsync(), wait(45000)]);
    if (fetched === 'timeout' || !fetched.isNew) return;
    await Updates.reloadAsync();
  } catch {
    // No signal or update server error: keep using the installed version.
  }
}

/** e.g. "v1.1.0 · update Dec 3, 10:15 AM" (or just the version when running the built-in code). */
export function appVersionLabel(version: string | undefined): string {
  const v = `v${version ?? '?'}`;
  if (Updates.isEmbeddedLaunch || !Updates.createdAt) return v;
  return `${v} · update ${Updates.createdAt.toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}`;
}
