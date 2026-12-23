"use client";

import { Download, X } from "lucide-react";
import { useEffect, useState } from "react";

import { Button } from "@/components/ui/button";
import { Card, CardBody } from "@/components/ui/card";

export interface BuildUpdatePromptProps {
  /** Whether a build update is available */
  isAvailable: boolean;
  /** Callback when user clicks "Refresh" to load the new build */
  onRefresh: () => void;
  /** Callback when user dismisses the prompt */
  onDismiss: () => void;
}

/**
 * Prompts users when a newer frontend build is available.
 *
 * The prompt is displayed non-modally and allows users to:
 * - Defer the update with a dismiss action
 * - Refresh immediately to load the new build
 *
 * This ensures long-lived sessions can safely update without interrupting
 * active payment or draft work.
 */
export function BuildUpdatePrompt({
  isAvailable,
  onRefresh,
  onDismiss
}: BuildUpdatePromptProps) {
  const [isVisible, setIsVisible] = useState(false);

  useEffect(() => {
    setIsVisible(isAvailable);
  }, [isAvailable]);

  if (!isVisible) {
    return null;
  }

  const handleDismiss = () => {
    setIsVisible(false);
    onDismiss();
  };

  const handleRefresh = () => {
    setIsVisible(false);
    onRefresh();
  };

  return (
    <div
      role="region"
      aria-label="Build Update Available"
      className="border-b border-blue-200 bg-blue-50 px-4 py-3"
    >
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Download
            aria-hidden="true"
            className="h-5 w-5 shrink-0 text-blue-700"
          />
          <div className="flex flex-col gap-1">
            <p className="text-sm font-semibold text-blue-950">
              A new version of LumenBazaar is available
            </p>
            <p className="text-xs text-blue-800">
              Refresh to load the latest build. Your unsaved work is preserved.
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={handleRefresh}
            className="whitespace-nowrap"
          >
            Refresh Now
          </Button>
          <button
            type="button"
            onClick={handleDismiss}
            className="inline-flex h-8 w-8 items-center justify-center rounded-md text-blue-700 hover:bg-blue-100 focus:outline-none focus:ring-1 focus:ring-blue-400"
            aria-label="Dismiss update notification"
            title="Dismiss"
          >
            <X aria-hidden="true" className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );
}
