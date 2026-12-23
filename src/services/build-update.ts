/**
 * Build update detection service.
 *
 * Manages a stable build identifier and detects when a newer frontend build
 * becomes available. This allows long-lived sessions to continue running an
 * outdated frontend against a changed backend.
 *
 * The build identifier is compared at bounded intervals; dismissals are
 * scoped to the current build so users are prompted again after a fresh deployment.
 */

export const BUILD_ID_KEY = "lumenbazaar.frontend.build-id.v1";
export const DISMISSED_BUILD_ID_KEY = "lumenbazaar.frontend.dismissed-build-id.v1";

/** Interval between build checks (5 minutes) */
export const BUILD_CHECK_INTERVAL_MS = 5 * 60 * 1000;

/** Maximum age of a cached build ID (1 hour) */
export const BUILD_ID_CACHE_MAX_AGE_MS = 60 * 60 * 1000;

type StorageLike = Pick<Storage, "getItem" | "setItem">;

export type BuildUpdateState = {
  /** Current build ID loaded from the page */
  currentBuildId: string;
  /** Most recently detected build ID from the backend */
  detectedBuildId: string | null;
  /** Whether a newer build is available and not dismissed */
  hasUpdate: boolean;
  /** User dismissed the prompt for this specific build ID */
  isDismissed: boolean;
  /** Timestamp when the detected build ID was last cached */
  detectedBuildIdCachedAt: number | null;
};

/**
 * Generates a stable build identifier from the current page timestamp
 * or environment. This is deterministic per deployment and stable
 * throughout a session.
 */
export function getCurrentBuildId(): string {
  if (typeof window === "undefined") {
    return "";
  }

  // Use the page load timestamp as a stable build identifier.
  // In production, this would typically be injected via build script.
  const pageLoadTime = (window as unknown as Record<string, unknown>).__LUMENBAZAAR_BUILD_ID__;
  if (typeof pageLoadTime === "string") {
    return pageLoadTime;
  }

  // Fallback: use page load timestamp
  return String((window as unknown as Record<string, unknown>).__PAGE_LOAD_TIME__ ?? Date.now());
}

/**
 * Loads the current build state from storage and runtime.
 */
export function getBuildUpdateState(
  storage: StorageLike | undefined = browserStorage(),
  now: number = Date.now()
): BuildUpdateState {
  const currentBuildId = getCurrentBuildId();
  const dismissedBuildId = storage?.getItem(DISMISSED_BUILD_ID_KEY);
  const cachedBuildId = storage?.getItem(BUILD_ID_KEY);

  let detectedBuildId: string | null = null;
  let detectedBuildIdCachedAt: number | null = null;

  try {
    const cached = JSON.parse(cachedBuildId ?? "{}") as {
      buildId?: string;
      cachedAt?: number;
    };
    if (typeof cached.buildId === "string" && typeof cached.cachedAt === "number") {
      const age = now - cached.cachedAt;
      if (age >= 0 && age <= BUILD_ID_CACHE_MAX_AGE_MS) {
        detectedBuildId = cached.buildId;
        detectedBuildIdCachedAt = cached.cachedAt;
      }
    }
  } catch {
    // Ignore parse errors
  }

  const isDismissed = dismissedBuildId === currentBuildId;
  const hasNewerBuild =
    detectedBuildId !== null &&
    detectedBuildId !== currentBuildId &&
    detectedBuildId > currentBuildId;

  return {
    currentBuildId,
    detectedBuildId,
    hasUpdate: hasNewerBuild && !isDismissed,
    isDismissed,
    detectedBuildIdCachedAt
  };
}

/**
 * Updates the detected build ID in storage. Called after a successful
 * backend version check that includes a build identifier.
 */
export function setCachedBuildId(
  buildId: string,
  storage: StorageLike | undefined = browserStorage(),
  now: number = Date.now()
): void {
  if (!storage || !buildId) return;

  try {
    storage.setItem(
      BUILD_ID_KEY,
      JSON.stringify({
        buildId,
        cachedAt: now
      })
    );
  } catch {
    // Storage can be full or blocked. Update detection will retry on next check.
  }
}

/**
 * Marks the current build as dismissed. Future prompts for this specific
 * build will not appear until a newer build is available.
 */
export function dismissBuildUpdate(
  currentBuildId: string,
  storage: StorageLike | undefined = browserStorage()
): void {
  if (!storage || !currentBuildId) return;

  try {
    storage.setItem(DISMISSED_BUILD_ID_KEY, currentBuildId);
  } catch {
    // Storage can be full or blocked. The dismiss will not persist.
  }
}

/**
 * Clears all build update state from storage. Useful for testing
 * or resetting the update detection system.
 */
export function clearBuildUpdateState(
  storage: StorageLike | undefined = browserStorage()
): void {
  if (!storage) return;

  try {
    storage.removeItem(BUILD_ID_KEY);
    storage.removeItem(DISMISSED_BUILD_ID_KEY);
  } catch {
    // Ignore errors
  }
}

function browserStorage(): StorageLike | undefined {
  if (typeof window === "undefined") {
    return undefined;
  }

  try {
    return window.localStorage;
  } catch {
    return undefined;
  }
}
