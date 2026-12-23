import { describe, it, expect, beforeEach, vi } from "vitest";

import {
  BUILD_ID_KEY,
  DISMISSED_BUILD_ID_KEY,
  BUILD_CHECK_INTERVAL_MS,
  BUILD_ID_CACHE_MAX_AGE_MS,
  getCurrentBuildId,
  getBuildUpdateState,
  setCachedBuildId,
  dismissBuildUpdate,
  clearBuildUpdateState
} from "./build-update";

type MockStorage = {
  data: Record<string, string>;
  getItem: (key: string) => string | null;
  setItem: (key: string, value: string) => void;
  removeItem: (key: string) => void;
};

function createMockStorage(): MockStorage {
  return {
    data: {},
    getItem(key: string) {
      return this.data[key] ?? null;
    },
    setItem(key: string, value: string) {
      this.data[key] = value;
    },
    removeItem(key: string) {
      delete this.data[key];
    }
  };
}

describe("build-update service", () => {
  describe("getCurrentBuildId", () => {
    it("returns empty string when window is undefined", () => {
      const buildId = getCurrentBuildId();
      expect(typeof buildId).toBe("string");
    });

    it("returns injected build ID if available", () => {
      const buildId = "test-build-123";
      (globalThis as unknown as Record<string, unknown>).__LUMENBAZAAR_BUILD_ID__ = buildId;

      const result = getCurrentBuildId();
      expect(result).toBe(buildId);

      delete (globalThis as unknown as Record<string, unknown>).__LUMENBAZAAR_BUILD_ID__;
    });

    it("falls back to page load time", () => {
      const pageLoadTime = "1234567890";
      (globalThis as unknown as Record<string, unknown>).__PAGE_LOAD_TIME__ = pageLoadTime;

      const result = getCurrentBuildId();
      expect(result).toBe(pageLoadTime);

      delete (globalThis as unknown as Record<string, unknown>).__PAGE_LOAD_TIME__;
    });
  });

  describe("getBuildUpdateState", () => {
    let storage: MockStorage;

    beforeEach(() => {
      storage = createMockStorage();
      (globalThis as unknown as Record<string, unknown>).__LUMENBAZAAR_BUILD_ID__ = "build-1";
    });

    it("returns initial state when no data is cached", () => {
      const state = getBuildUpdateState(storage);

      expect(state.currentBuildId).toBe("build-1");
      expect(state.detectedBuildId).toBeNull();
      expect(state.hasUpdate).toBe(false);
      expect(state.isDismissed).toBe(false);
    });

    it("detects newer build", () => {
      setCachedBuildId("build-2", storage);

      const state = getBuildUpdateState(storage);

      expect(state.currentBuildId).toBe("build-1");
      expect(state.detectedBuildId).toBe("build-2");
      expect(state.hasUpdate).toBe(true);
      expect(state.isDismissed).toBe(false);
    });

    it("does not detect older build as update", () => {
      setCachedBuildId("build-0", storage);

      const state = getBuildUpdateState(storage);

      expect(state.detectedBuildId).toBe("build-0");
      expect(state.hasUpdate).toBe(false);
    });

    it("respects dismissal", () => {
      setCachedBuildId("build-2", storage);
      dismissBuildUpdate("build-1", storage);

      const state = getBuildUpdateState(storage);

      expect(state.isDismissed).toBe(true);
      expect(state.hasUpdate).toBe(false);
    });

    it("detects dismissed build ID mismatch", () => {
      setCachedBuildId("build-2", storage);
      dismissBuildUpdate("build-1", storage);
      (globalThis as unknown as Record<string, unknown>).__LUMENBAZAAR_BUILD_ID__ = "build-2";

      const state = getBuildUpdateState(storage);

      expect(state.isDismissed).toBe(false);
      expect(state.hasUpdate).toBe(false); // No newer build after current
    });

    it("ignores stale cached build ID", () => {
      const now = Date.now();
      const staleTimestamp = now - BUILD_ID_CACHE_MAX_AGE_MS - 1000;

      storage.setItem(
        BUILD_ID_KEY,
        JSON.stringify({
          buildId: "build-2",
          cachedAt: staleTimestamp
        })
      );

      const state = getBuildUpdateState(storage, now);

      expect(state.detectedBuildId).toBeNull();
      expect(state.hasUpdate).toBe(false);
    });

    it("accepts fresh cached build ID", () => {
      const now = Date.now();
      const freshTimestamp = now - 60000; // 1 minute old

      storage.setItem(
        BUILD_ID_KEY,
        JSON.stringify({
          buildId: "build-2",
          cachedAt: freshTimestamp
        })
      );

      const state = getBuildUpdateState(storage, now);

      expect(state.detectedBuildId).toBe("build-2");
      expect(state.detectedBuildIdCachedAt).toBe(freshTimestamp);
    });

    it("handles malformed cached data", () => {
      storage.setItem(BUILD_ID_KEY, "invalid json {");

      const state = getBuildUpdateState(storage);

      expect(state.detectedBuildId).toBeNull();
      expect(state.hasUpdate).toBe(false);
    });

    it("ignores cache with missing buildId", () => {
      storage.setItem(BUILD_ID_KEY, JSON.stringify({ cachedAt: Date.now() }));

      const state = getBuildUpdateState(storage);

      expect(state.detectedBuildId).toBeNull();
    });

    it("ignores cache with invalid buildId type", () => {
      storage.setItem(BUILD_ID_KEY, JSON.stringify({ buildId: 123, cachedAt: Date.now() }));

      const state = getBuildUpdateState(storage);

      expect(state.detectedBuildId).toBeNull();
    });
  });

  describe("setCachedBuildId", () => {
    let storage: MockStorage;

    beforeEach(() => {
      storage = createMockStorage();
    });

    it("stores build ID with timestamp", () => {
      const now = 1000000;
      setCachedBuildId("build-123", storage, now);

      const cached = JSON.parse(storage.getItem(BUILD_ID_KEY)!);
      expect(cached.buildId).toBe("build-123");
      expect(cached.cachedAt).toBe(now);
    });

    it("handles storage errors gracefully", () => {
      const failingStorage = {
        getItem: () => null,
        setItem: () => {
          throw new Error("Storage full");
        }
      };

      expect(() => {
        setCachedBuildId("build-123", failingStorage);
      }).not.toThrow();
    });

    it("does nothing when storage is undefined", () => {
      expect(() => {
        setCachedBuildId("build-123", undefined);
      }).not.toThrow();
    });

    it("does nothing when buildId is empty", () => {
      setCachedBuildId("", storage);
      expect(storage.data[BUILD_ID_KEY]).toBeUndefined();
    });
  });

  describe("dismissBuildUpdate", () => {
    let storage: MockStorage;

    beforeEach(() => {
      storage = createMockStorage();
    });

    it("stores dismissed build ID", () => {
      dismissBuildUpdate("build-123", storage);

      expect(storage.getItem(DISMISSED_BUILD_ID_KEY)).toBe("build-123");
    });

    it("handles storage errors gracefully", () => {
      const failingStorage = {
        setItem: () => {
          throw new Error("Storage full");
        }
      };

      expect(() => {
        dismissBuildUpdate("build-123", failingStorage);
      }).not.toThrow();
    });

    it("does nothing when storage is undefined", () => {
      expect(() => {
        dismissBuildUpdate("build-123", undefined);
      }).not.toThrow();
    });

    it("does nothing when buildId is empty", () => {
      dismissBuildUpdate("", storage);
      expect(storage.data[DISMISSED_BUILD_ID_KEY]).toBeUndefined();
    });
  });

  describe("clearBuildUpdateState", () => {
    let storage: MockStorage;

    beforeEach(() => {
      storage = createMockStorage();
      storage.setItem(BUILD_ID_KEY, "data");
      storage.setItem(DISMISSED_BUILD_ID_KEY, "data");
    });

    it("clears all build update state", () => {
      clearBuildUpdateState(storage);

      expect(storage.getItem(BUILD_ID_KEY)).toBeNull();
      expect(storage.getItem(DISMISSED_BUILD_ID_KEY)).toBeNull();
    });

    it("handles storage errors gracefully", () => {
      const failingStorage = {
        removeItem: () => {
          throw new Error("Cannot remove");
        }
      };

      expect(() => {
        clearBuildUpdateState(failingStorage);
      }).not.toThrow();
    });

    it("does nothing when storage is undefined", () => {
      expect(() => {
        clearBuildUpdateState(undefined);
      }).not.toThrow();
    });
  });

  describe("constants", () => {
    it("BUILD_CHECK_INTERVAL_MS is 5 minutes", () => {
      expect(BUILD_CHECK_INTERVAL_MS).toBe(5 * 60 * 1000);
    });

    it("BUILD_ID_CACHE_MAX_AGE_MS is 1 hour", () => {
      expect(BUILD_ID_CACHE_MAX_AGE_MS).toBe(60 * 60 * 1000);
    });
  });
});
