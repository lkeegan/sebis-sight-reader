/**
 * Keeps installed copies of the app (e.g. an iPad home-screen PWA) up to date.
 *
 * iOS often resumes a home-screen app instead of relaunching it, and a CDN may cache sw.js,
 * so relying on the browser's own service-worker update check can leave users on an old
 * build for hours. Instead:
 * - the service worker is registered under a per-build URL, so no cache can serve a stale one;
 * - every time the app becomes visible we ask the service worker to update and compare the
 *   running bundle with the one referenced by the live index.html;
 * - when they differ we reload, but never in the middle of a session: the reload waits until
 *   the app is idle again (back on the clef screen).
 */

const BUNDLE_PATTERN = /assets\/index-[\w-]+\.js/;
const UPDATE_CHECK_PARAM = "update-check";
const RELOADED_FOR_KEY = "sebis-sight-reader:reloaded-for";
const PERIODIC_CHECK_MS = 15 * 60 * 1000;

/** Returns the hashed entry bundle path (e.g. "assets/index-AbC123.js") found in `text`. */
export function bundleNameFrom(text: string | null | undefined): string | null {
  return text?.match(BUNDLE_PATTERN)?.[0] ?? null;
}

interface AppUpdateOptions {
  base: string;
  buildId: string;
  /** True while reloading would interrupt the user (e.g. during a session). */
  isBusy: () => boolean;
}

export function setupAppUpdates({ base, buildId, isBusy }: AppUpdateOptions) {
  let pendingReload = false;
  let reloading = false;
  let registration: ServiceWorkerRegistration | null = null;

  const reloadNow = () => {
    if (reloading) return;
    reloading = true;
    window.location.reload();
  };

  const requestReload = () => {
    if (isBusy()) {
      pendingReload = true;
    } else {
      reloadNow();
    }
  };

  const runningBundle = () =>
    bundleNameFrom(document.querySelector<HTMLScriptElement>('script[type="module"][src*="/assets/index-"]')?.src);

  const checkForUpdate = async () => {
    registration?.update().catch(() => {});
    const current = runningBundle();
    if (!current) return; // Dev server: nothing to compare.
    try {
      const response = await fetch(`${base}index.html?${UPDATE_CHECK_PARAM}=${Date.now()}`, { cache: "no-store" });
      if (!response.ok) return;
      const latest = bundleNameFrom(await response.text());
      if (!latest || latest === current) {
        sessionStorage.removeItem(RELOADED_FOR_KEY);
        return;
      }
      // Guard against a reload loop if something still serves the old page after reloading.
      if (sessionStorage.getItem(RELOADED_FOR_KEY) === latest) return;
      sessionStorage.setItem(RELOADED_FOR_KEY, latest);
      requestReload();
    } catch {
      // Offline: keep running the cached version.
    }
  };

  if ("serviceWorker" in navigator) {
    navigator.serviceWorker
      .register(`${base}sw.js?v=${encodeURIComponent(buildId)}`, { scope: base, updateViaCache: "none" })
      .then((reg) => {
        registration = reg;
      })
      .catch(() => {});
    // No reload on "controllerchange": pages are fetched network-first, so a new service worker
    // taking over doesn't change what this page runs; the bundle comparison below does that.
  }

  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") void checkForUpdate();
  });
  window.addEventListener("pageshow", (event) => {
    if (event.persisted) void checkForUpdate();
  });
  window.setInterval(() => {
    if (document.visibilityState === "visible") void checkForUpdate();
  }, PERIODIC_CHECK_MS);
  void checkForUpdate();

  return {
    checkForUpdate,
    /** Call when the app reaches a point where reloading is harmless. */
    notifyIdle() {
      if (pendingReload) reloadNow();
    },
  };
}
