import { z } from "zod";

import { loadRuntimeConfig, stripTrailingSlash } from "@/config/runtime";
import { networkIdSchema } from "@/config/networks";
import { isValidLocale, isValidTimezone } from "@/lib/datetime-formatter";
import {
  SAVED_DISCOVERY_SEARCHES_STORAGE_KEY,
  clearSavedDiscoverySearches
} from "@/services/discovery-saved-searches";

export const frontendSettingsStorageKey = "lumenbazaar.frontend.settings.v1";

export const operatorRefreshIntervals = [0, 10, 30, 60, 300] as const;
export type OperatorRefreshInterval = (typeof operatorRefreshIntervals)[number];

export const operatorRefreshStorageKeys = {
  dashboard: "lumenbazaar.frontend.operator.refresh.dashboard.v1",
  health: "lumenbazaar.frontend.operator.refresh.health.v1",
  conformance: "lumenbazaar.frontend.operator.refresh.conformance.v1"
} as const;

export type OperatorViewKey = keyof typeof operatorRefreshStorageKeys;

export function loadOperatorRefreshInterval(
  view: OperatorViewKey,
  storage: StorageLike | undefined = browserStorage()
): OperatorRefreshInterval {
  const key = operatorRefreshStorageKeys[view];
  const raw = storage?.getItem(key);
  if (raw === null || raw === undefined) {
    return 30;
  }
  const parsed = Number(raw);
  if ((operatorRefreshIntervals as readonly number[]).includes(parsed)) {
    return parsed as OperatorRefreshInterval;
  }
  return 30;
}

export function saveOperatorRefreshInterval(
  view: OperatorViewKey,
  interval: OperatorRefreshInterval,
  storage: StorageLike | undefined = browserStorage()
): OperatorRefreshInterval {
  if (!(operatorRefreshIntervals as readonly number[]).includes(interval)) {
    throw new Error("Invalid operator refresh interval");
  }
  const key = operatorRefreshStorageKeys[view];
  storage?.setItem(key, String(interval));
  return interval;
}

const walletPreferenceSchema = z.enum(["freighter", "manual", "none"]);

/** Bounded display densities for discovery results. */
export const discoveryDensitySchema = z.enum(["comfortable", "compact"]);
export type DiscoveryDensity = z.infer<typeof discoveryDensitySchema>;

/**
 * Timezone schema: validates against supported IANA timezone IDs
 * Examples: "UTC", "America/New_York", "Europe/London", "Asia/Tokyo"
 */
const timezoneSchema = z.string().refine(isValidTimezone, "Must be a valid IANA timezone ID");

/**
 * Locale schema: validates against supported BCP 47 locale codes
 * Examples: "en-US", "de-DE", "fr-FR", "ja-JP"
 */
const localeSchema = z.string().refine(isValidLocale, "Must be a valid BCP 47 locale code");

export const frontendSettingsSchema = z.object({
  facilitatorUrl: z.string().url(),
  network: networkIdSchema,
  walletPreference: walletPreferenceSchema,
  /** IANA timezone ID for datetime display (e.g., "America/New_York", "UTC") */
  timezoneId: timezoneSchema,
  /** BCP 47 locale code for formatting (e.g., "en-US", "de-DE") */
  localeCode: localeSchema
});

export type WalletPreference = z.infer<typeof walletPreferenceSchema>;
export type FrontendSettings = z.infer<typeof frontendSettingsSchema>;

import { getDefaultLocale, getDefaultTimezone } from "@/lib/datetime-formatter";

type StorageLike = Pick<Storage, "getItem" | "removeItem" | "setItem">;

export function defaultFrontendSettings(): FrontendSettings {
  const config = loadRuntimeConfig();

  return {
    facilitatorUrl: config.apiBaseUrl,
    network: config.defaultNetwork,
    walletPreference: "freighter",
    timezoneId: getDefaultTimezone(),
    localeCode: getDefaultLocale()
  };
}

export function loadFrontendSettings(storage: StorageLike | undefined = browserStorage()) {
  const defaults = defaultFrontendSettings();

  if (storage === undefined) {
    return defaults;
  }

  const raw = storage.getItem(frontendSettingsStorageKey);

  if (raw === null) {
    return defaults;
  }

  try {
    return frontendSettingsSchema.parse({
      ...defaults,
      ...JSON.parse(raw)
    });
  } catch {
    return defaults;
  }
}

export function saveFrontendSettings(settings: FrontendSettings, storage = browserStorage()) {
  const parsed = frontendSettingsSchema.parse({
    ...settings,
    facilitatorUrl: stripTrailingSlash(settings.facilitatorUrl)
  });

  storage?.setItem(frontendSettingsStorageKey, JSON.stringify(parsed));
  return parsed;
}

export function resetFrontendSettings(storage = browserStorage()) {
  storage?.removeItem(frontendSettingsStorageKey);
  return defaultFrontendSettings();
}

/** Bounded discovery display density, persisted separately from network settings. */
export const discoveryDensityStorageKey = "lumenbazaar.frontend.discovery-density.v1";

export function loadDiscoveryDensity(
  storage: StorageLike | undefined = browserStorage()
): DiscoveryDensity {
  const raw = storage?.getItem(discoveryDensityStorageKey);

  if (raw === null || raw === undefined) {
    return "comfortable";
  }

  const parsed = discoveryDensitySchema.safeParse(raw);
  return parsed.success ? parsed.data : "comfortable";
}

export function saveDiscoveryDensity(
  density: DiscoveryDensity,
  storage: StorageLike | undefined = browserStorage()
): DiscoveryDensity {
  const parsed = discoveryDensitySchema.parse(density);
  storage?.setItem(discoveryDensityStorageKey, parsed);
  return parsed;
}

export function resetDiscoveryDensity(
  storage: StorageLike | undefined = browserStorage()
): DiscoveryDensity {
  storage?.removeItem(discoveryDensityStorageKey);
  return "comfortable";
}

/**
 * Browser-local telemetry preference. `null` means no explicit choice yet and
 * the runtime config flag decides.
 */
export const telemetryPreferenceStorageKey = "lumenbazaar.frontend.telemetry.v1";
export const telemetryPreferenceSchema = z.enum(["enabled", "disabled"]);
export type TelemetryPreference = z.infer<typeof telemetryPreferenceSchema>;

export function loadTelemetryPreference(
  storage: StorageLike | undefined = browserStorage()
): TelemetryPreference | null {
  const raw = storage?.getItem(telemetryPreferenceStorageKey);
  if (raw === null || raw === undefined) return null;
  const parsed = telemetryPreferenceSchema.safeParse(raw);
  return parsed.success ? parsed.data : null;
}

export function saveTelemetryPreference(
  preference: TelemetryPreference,
  storage: StorageLike | undefined = browserStorage()
): TelemetryPreference {
  const parsed = telemetryPreferenceSchema.parse(preference);
  storage?.setItem(telemetryPreferenceStorageKey, parsed);
  return parsed;
}

export function resetTelemetryPreference(storage: StorageLike | undefined = browserStorage()) {
  storage?.removeItem(telemetryPreferenceStorageKey);
  return null;
}

/**
 * Browser-local keys removed by Settings > "Clear local data": frontend
 * preferences, the discovery density preference, and saved discovery searches.
 *
 * The list is explicit on purpose. Wallet preferences, payment and receipt
 * state, seller drafts, bookmarks, saved transaction views, shared table column
 * preferences, and accessibility settings are never removed by this action.
 */
export const frontendLocalDataStorageKeys = [
  frontendSettingsStorageKey,
  discoveryDensityStorageKey,
  SAVED_DISCOVERY_SEARCHES_STORAGE_KEY
] as const;

/**
 * Clears the frontend's local preference data (see
 * `frontendLocalDataStorageKeys`) and returns the default settings. Nothing is
 * deleted on a server.
 */
export function clearFrontendLocalData(
  storage: StorageLike | undefined = browserStorage()
): FrontendSettings {
  resetFrontendSettings(storage);
  resetDiscoveryDensity(storage);
  clearSavedDiscoverySearches(storage);

  return defaultFrontendSettings();
}

export const sellerApiKeysStorageKey = "lumenbazaar.frontend.seller-api-keys.v1";

export const sellerApiKeySchema = z.object({
  id: z.string(),
  label: z.string(),
  scopes: z.array(z.string()),
  createdAt: z.string(),
  lastUse: z.string().nullable(),
  status: z.enum(["active", "revoked"]),
  secret: z.string().optional()
});

export type SellerApiKey = z.infer<typeof sellerApiKeySchema>;

export function loadSellerApiKeys(storage: StorageLike | undefined = browserStorage()): SellerApiKey[] {
  if (!storage) return [];
  const raw = storage.getItem(sellerApiKeysStorageKey);
  if (!raw) {
    const initial: SellerApiKey[] = [
      {
        id: "key_default_1",
        label: "Default Seller Key",
        scopes: ["resources:write", "payments:read"],
        createdAt: new Date().toISOString(),
        lastUse: null,
        status: "active"
      }
    ];
    storage.setItem(sellerApiKeysStorageKey, JSON.stringify(initial));
    return initial;
  }
  try {
    return z.array(sellerApiKeySchema).parse(JSON.parse(raw));
  } catch {
    return [];
  }
}

export function rotateSellerApiKey(label: string, scopes: string[], storage: StorageLike | undefined = browserStorage()): { key: SellerApiKey; secret: string } {
  const keys = loadSellerApiKeys(storage);
  const newId = "key_" + Math.random().toString(36).substring(2, 9);
  const secret = "lb_sk_live_" + Math.random().toString(36).substring(2, 15) + Math.random().toString(36).substring(2, 15);
  const newKey: SellerApiKey = {
    id: newId,
    label,
    scopes,
    createdAt: new Date().toISOString(),
    lastUse: null,
    status: "active"
  };
  const updated = [newKey, ...keys];
  storage?.setItem(sellerApiKeysStorageKey, JSON.stringify(updated));
  return { key: newKey, secret };
}

export function revokeSellerApiKey(id: string, storage: StorageLike | undefined = browserStorage()): SellerApiKey[] {
  const keys = loadSellerApiKeys(storage);
  const updated = keys.map((k) => k.id === id ? { ...k, status: "revoked" as const } : k);
  storage?.setItem(sellerApiKeysStorageKey, JSON.stringify(updated));
  return updated;
}

function browserStorage(): StorageLike | undefined {
  if (typeof window === "undefined") {
    return undefined;
  }

  return window.localStorage;
}
