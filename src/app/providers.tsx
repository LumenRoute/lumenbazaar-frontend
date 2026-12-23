import { QueryClientProvider } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { useWallet } from "@/components/layout/network-status-provider";

import { TelemetryProvider } from "@/app/telemetry-context";
import { ThemeProvider } from "@/components/layout/theme-provider";
import { MotionProvider } from "@/hooks/motion-context";
import { NetworkStatusProvider } from "@/components/layout/network-status-provider";
import { RouteTelemetry } from "@/components/layout/route-telemetry";
import { SellerSessionProvider } from "@/components/seller/seller-session-provider";
import { SchemaCompatibilityBanner } from "@/components/ui/surfaces";
import { BuildUpdatePrompt } from "@/components/layout/build-update-prompt";
import { apiClient } from "@/services/api/client";
import { loadRuntimeConfig } from "@/config/runtime";
import { createQueryClient, installVisibilityPolling } from "@/services/api/query";
import {
  createTelemetryService,
  ConsoleSink,
  NoOpSink,
  type TelemetryService
} from "@/services/telemetry";
import type { ConsentStatus } from "@/services/telemetry/types";
import {
  getBuildUpdateState,
  setCachedBuildId,
  dismissBuildUpdate,
  BUILD_CHECK_INTERVAL_MS
} from "@/services/build-update";

function initializeTelemetry(): TelemetryService {
  const config = loadRuntimeConfig();
  const enabled = config.features.enableTelemetry;

  const consentStatus: ConsentStatus = !config.features.enableTelemetry
    ? "disabled_by_config"
    : "enabled";

  // Use console sink in development for visibility
  const isDev = typeof process !== "undefined" && process.env.NODE_ENV === "development";
  const sink = enabled ? (isDev ? new ConsoleSink() : new NoOpSink()) : new NoOpSink();

  const telemetryService = createTelemetryService({
    enabled,
    consentStatus,
    networkId: config.defaultNetwork,
    sink
  });

  // Emit app_initialized event
  telemetryService.emit({
    eventType: "app_initialized",
    context: {
      sessionId: generateSessionId(),
      networkId: config.defaultNetwork
    },
    data: {
      type: "app_initialized",
      telemetryEnabled: enabled,
      consentStatus
    }
  });

  return telemetryService;
}

function generateSessionId(): string {
  // Generate a unique, opaque session ID (not wallet-specific)
  const array = new Uint8Array(16);
  if (typeof crypto !== "undefined" && crypto.getRandomValues) {
    crypto.getRandomValues(array);
  } else {
    // Fallback for environments without crypto API
    for (let i = 0; i < array.length; i++) {
      array[i] = Math.floor(Math.random() * 256);
    }
  }
  return Array.from(array, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export function Providers({ children }: { children: React.ReactNode }) {
  const [queryClient] = useState(() => createQueryClient());
  const [telemetryService] = useState(() => initializeTelemetry());
  const [schemaStatus, setSchemaStatus] = useState<"compatible" | "incompatible" | "unknown">("compatible");
  const [backendRevision, setBackendRevision] = useState<string | undefined>();
  const [hasBuildUpdate, setHasBuildUpdate] = useState(false);
  const config = loadRuntimeConfig();
  const [previousNetwork, setPreviousNetwork] = useState<string | null>(null);
  const wallet = useWallet();
  const previousNetworkRef = useRef<string | null>(null);
  const buildCheckTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => installVisibilityPolling(queryClient).dispose, [queryClient]);

  useEffect(() => {
    let mounted = true;

    async function checkCompatibility() {
      try {
        const version = await apiClient.getVersion();
        const readiness = await apiClient.getReadiness();
        const supported = await apiClient.getSupported();

        const rev = version.commit ?? version.version;
        const expected = config.schemaRevision;

        if (!mounted) return;
        setBackendRevision(rev);

        // Update cached build ID if available from backend
        if (rev) {
          setCachedBuildId(rev);
        }

        if (version.version !== "0.1.0" || !readiness.ok) {
          setSchemaStatus("incompatible");
        } else if (rev && expected && rev !== expected && version.version !== expected) {
          setSchemaStatus("incompatible");
        } else {
          setSchemaStatus("compatible");
        }
      } catch {
        if (!mounted) return;
        setSchemaStatus("unknown");
      }
    }

    checkCompatibility();

    return () => {
      mounted = false;
    };
  }, [config.schemaRevision]);

  useEffect(() => {
    if (previousNetwork && wallet.actualNetwork !== previousNetwork) {
      queryClient.cancelQueries();
      queryClient.invalidateQueries({
        predicate: (query) => {
          const key = query.queryKey as string[];
          return key.includes(previousNetworkRef.current as string);
        }
      });
    }
    previousNetworkRef.current = wallet.actualNetwork;
  }, [wallet.actualNetwork, queryClient]);

  // Check for build updates at bounded intervals
  useEffect(() => {
    const checkForBuildUpdate = () => {
      const state = getBuildUpdateState();
      setHasBuildUpdate(state.hasUpdate);

      // Schedule next check
      buildCheckTimeoutRef.current = setTimeout(checkForBuildUpdate, BUILD_CHECK_INTERVAL_MS);
    };

    // Initial check
    checkForBuildUpdate();

    return () => {
      if (buildCheckTimeoutRef.current) {
        clearTimeout(buildCheckTimeoutRef.current);
      }
    };
  }, []);

  function handleRefresh() {
    window.location.reload();
  }

  function handleDismissBuildUpdate() {
    const state = getBuildUpdateState();
    dismissBuildUpdate(state.currentBuildId);
    setHasBuildUpdate(false);
  }

  return (
    <QueryClientProvider client={queryClient}>
      <ThemeProvider>
        <MotionProvider>
          <NetworkStatusProvider>
            <TelemetryProvider service={telemetryService}>
              <SellerSessionProvider>
                <BuildUpdatePrompt
                  isAvailable={hasBuildUpdate}
                  onRefresh={handleRefresh}
                  onDismiss={handleDismissBuildUpdate}
                />
                <SchemaCompatibilityBanner
                  status={schemaStatus}
                  expectedRevision={config.schemaRevision}
                  backendRevision={backendRevision}
                  onRefresh={handleRefresh}
                />
                {children}
              </SellerSessionProvider>
            </TelemetryProvider>
          </NetworkStatusProvider>
        </MotionProvider>
      </ThemeProvider>
    </QueryClientProvider>
  );
}
