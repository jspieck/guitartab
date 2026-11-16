/** `0.0.0+d314e4b` → `0.0.0 (d314e4b)`; a version without a commit stays as it is. */
export function formatAppVersion(version: string): string {
  const [release, commit] = version.split('+')
  return commit ? `${release} (${commit})` : release
}

/** This build's version for display (set by site/appVersion.ts, Big win 33). */
export const APP_VERSION_LABEL = formatAppVersion(__APP_VERSION__)
