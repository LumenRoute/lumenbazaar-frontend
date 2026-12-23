"use client";

import { AlertTriangle } from "lucide-react";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import type { PriceRevision } from "../../services/resource-detail";

type PriceRevisionWarningModalProps = {
  open: boolean;
  revision: PriceRevision;
  onClose: () => void;
  onAcknowledge: () => void;
};

export function PriceRevisionWarningModal({
  open,
  revision,
  onClose,
  onAcknowledge
}: PriceRevisionWarningModalProps) {
  const [acknowledged, setAcknowledged] = useState(false);

  if (!open) return null;

  const isDifferentAsset = revision.oldAsset !== revision.newAsset;

  return (
    <div
      aria-modal="true"
      aria-labelledby="price-revision-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
      role="dialog"
    >
      <div className="w-full max-w-lg rounded-lg bg-white p-6 shadow-xl">
        <div className="flex items-start gap-3">
          <div className="rounded-full bg-amber-100 p-2 text-amber-800">
            <AlertTriangle aria-hidden="true" className="h-6 w-6" />
          </div>
          <div className="flex-1">
            <h3 id="price-revision-title" className="text-lg font-semibold text-slate-950">
              Price update detected
            </h3>
            <p className="mt-1 text-sm text-slate-600">
              The resource terms have changed since you loaded this page. Review the updated amount
              and asset below before authorizing.
            </p>
            <div className="mt-4 grid grid-cols-2 gap-4 rounded-md border border-slate-200 bg-slate-50 p-4 text-sm">
              <div>
                <span className="block text-xs font-semibold text-slate-500">Previous terms</span>
                <p className="mt-1 font-medium text-slate-900">
                  Amount: {revision.oldAmount}
                </p>
                <p className="mt-1 break-all text-xs text-slate-700">
                  Asset: {revision.oldAssetCode ?? revision.oldAsset}
                </p>
              </div>
              <div>
                <span className="block text-xs font-semibold text-amber-700">Updated terms</span>
                <p className="mt-1 font-medium text-amber-950">
                  Amount: {revision.newAmount}
                </p>
                <p className="mt-1 break-all text-xs text-amber-900">
                  Asset: {revision.newAssetCode ?? revision.newAsset}
                </p>
              </div>
            </div>
            {isDifferentAsset ? (
              <p className="mt-3 text-xs font-medium text-amber-800">
                Notice: The requested payment asset has also changed.
              </p>
            ) : null}
            <div className="mt-4 flex items-center gap-2">
              <input
                id="acknowledge-revision-checkbox"
                type="checkbox"
                checked={acknowledged}
                onChange={(e) => setAcknowledged(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-slate-900 focus:ring-slate-500"
              />
              <label
                htmlFor="acknowledge-revision-checkbox"
                className="text-sm font-medium text-slate-900"
              >
                I acknowledge price change and accept updated terms
              </label>
            </div>
            <div className="mt-6 flex justify-end gap-3">
              <Button onClick={onClose} variant="secondary" type="button">
                Cancel
              </Button>
              <Button
                disabled={!acknowledged}
                onClick={() => {
                  if (acknowledged) {
                    onAcknowledge();
                  }
                }}
                type="button"
              >
                Continue
              </Button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
