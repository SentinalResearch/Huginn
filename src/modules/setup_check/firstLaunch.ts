/**
 * `setup_check` module: remembers whether the Setup check has been shown, so it opens by itself
 * only on the very first launch. Settings ▸ Setup check opens it any time after that.
 *
 * Kept in the window's localStorage, like the editor settings. Pure apart from the `storage`
 * passed in, so firstLaunch.test.ts can use a stand-in.
 */

/** The localStorage key. ".v1" so a future, different first-run screen can show once again. */
export const SETUP_SEEN_KEY = "huginn.setup-check-seen.v1";

/** The bit of localStorage this file uses. */
type KeyStore = Pick<Storage, "getItem" | "setItem">;

/** True when the Setup check has not been shown yet on this Mac. A broken store counts as seen. */
export function isFirstLaunch(storage: KeyStore): boolean {
  try {
    return storage.getItem(SETUP_SEEN_KEY) === null;
  } catch {
    return false;
  }
}

/** Records that the Setup check was shown. Side effect: writes one localStorage key. */
export function markSetupSeen(storage: KeyStore): void {
  try {
    storage.setItem(SETUP_SEEN_KEY, new Date().toISOString());
  } catch {
    // Storage full or off: the check may show once more next launch, which is harmless.
  }
}
