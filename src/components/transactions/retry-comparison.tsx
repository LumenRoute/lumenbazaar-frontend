"use client";

import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import {
  canComparePaymentRetries,
  retryComparisonEvidence,
  type PaymentActivity
} from "@/services/payments";

export function RetryComparison({
  first,
  second,
  onClose
}: {
  first: PaymentActivity;
  second: PaymentActivity;
  onClose: () => void;
}) {
  const canCompare = canComparePaymentRetries(first, second);
  const evidence = canCompare ? retryComparisonEvidence(first, second) : [];

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between">
        <h2 className="text-lg font-semibold">Retry evidence comparison</h2>
        <Button onClick={onClose} type="button" variant="secondary">
          Close
        </Button>
      </CardHeader>
      <CardBody className="space-y-3">
        {canCompare ? (
          <>
            <p className="text-sm text-slate-600">
              These attempts have verified matching payment-session evidence. Differences describe
              recorded evidence only and do not determine payment validity.
            </p>
            <div
              aria-label="Retry comparison evidence"
              className="overflow-x-auto"
              role="region"
              tabIndex={0}
            >
              <table className="w-full min-w-[42rem] text-left text-sm">
                <caption className="sr-only">
                  Evidence comparison between attempts {first.attempt.id} and {second.attempt.id}
                </caption>
                <thead>
                  <tr>
                    <th className="p-2" scope="col">
                      Evidence
                    </th>
                    <th className="break-all p-2" scope="col">
                      {first.attempt.id}
                    </th>
                    <th className="break-all p-2" scope="col">
                      {second.attempt.id}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {evidence.map(({ label, first: firstValue, second: secondValue }) => {
                    const changed = firstValue !== secondValue;
                    const state = changed ? "Changed" : "Unchanged";

                    return (
                      <tr
                        className={changed ? "border-t bg-amber-50" : "border-t bg-slate-50"}
                        data-evidence-state={changed ? "changed" : "unchanged"}
                        key={label}
                      >
                        <th className="p-2 font-medium" scope="row">
                          <span>{label}</span>
                          <span
                            className={
                              changed
                                ? "ml-2 inline-flex rounded px-1.5 py-0.5 text-xs font-medium text-amber-900"
                                : "ml-2 inline-flex rounded px-1.5 py-0.5 text-xs font-medium text-slate-700"
                            }
                          >
                            {state}
                          </span>
                        </th>
                        <td className="break-all p-2">{displayEvidence(firstValue)}</td>
                        <td className="break-all p-2">{displayEvidence(secondValue)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <p className="text-xs text-slate-500">
              “Evidence not recorded” means the backend did not provide a value; it is not an
              indication that a payment is invalid.
            </p>
          </>
        ) : (
          <p className="text-sm text-amber-900" role="alert">
            These attempts cannot be compared because matching payment-session evidence could not
            be verified.
          </p>
        )}
      </CardBody>
    </Card>
  );
}

function displayEvidence(value: string | null | undefined) {
  return value == null || value === "" ? "Evidence not recorded" : value;
}
