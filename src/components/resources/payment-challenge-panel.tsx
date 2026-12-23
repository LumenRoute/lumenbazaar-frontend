"use client";

import { ExternalLink, RefreshCw, ShieldCheck, WalletCards } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { revealDirectionalControls } from "@/lib/bidi";
import { METADATA_DISPLAY_LIMITS } from "@/lib/display-limits";
import { loadRuntimeConfig } from "@/config/runtime";
import { apiClient } from "@/services/api/client";
import type { Resource } from "@/services/api/schemas";
import { readActiveWalletAccount } from "@/services/wallets";
import { checkPaymentPreflight, type PreflightCheckError } from "@/services/stellar/preflight";
import {
  AuthorizationError,
  authorizePaymentChallenge,
  type SignedPaymentAuthorization
} from "@/services/x402/authorization";
import {
  assertNoSecretMaterial,
  challengeDetailFields,
  challengeSecondsRemaining,
  challengeSupportSummary,
  ChallengeError,
  challengeTerms,
  ChallengeTermsChangedError,
  expectedTermsForResource,
  isChallengeExpired,
  requestPaymentChallenge,
  type ChallengeTermChange,
  type ChallengeTerms,
  type ValidatedPaymentChallenge
} from "@/services/x402/challenge";
import {
  paidFlowCoordinator,
  paidFlowStateLabels,
  type PaidFlowOutcome,
  type PaidFlowState
} from "@/services/x402/paid-flow";
import { explorerTransactionUrl, paymentAnnouncementManager } from "@/services/payments";

import { DetailField } from "./detail-field";
import { PaidResponseView } from "./paid-response-view";
import { PriceRevisionWarningModal } from "./price-revision-warning-modal";
import { compareResourcePriceSnapshot, type PriceRevision } from "../../services/resource-detail";

type PaymentChallengePanelProps = {
  resource: Resource;
  source: "api" | "demo";
};

export function PaymentChallengePanel({ resource, source }: PaymentChallengePanelProps) {
  const [challenge, setChallenge] = useState<ValidatedPaymentChallenge>();
  const [authorization, setAuthorization] = useState<SignedPaymentAuthorization>();
  const [error, setError] = useState<string>();
  const [preflightError, setPreflightError] = useState<PreflightCheckError>();
  const [isLoading, setIsLoading] = useState(false);
  const [isSigning, setIsSigning] = useState(false);
  const [isCheckingFinality, setIsCheckingFinality] = useState(false);
  const [isPaying, setIsPaying] = useState(false);
  const [flowState, setFlowState] = useState<PaidFlowState>();
  const [outcome, setOutcome] = useState<PaidFlowOutcome>();
  const [politeAnnouncement, setPoliteAnnouncement] = useState<string>("");
  const [assertiveAnnouncement, setAssertiveAnnouncement] = useState<string>("");
  const [clock, setClock] = useState(() => Date.now());
  const [summaryArmed, setSummaryArmed] = useState(false);
  const [summaryCopied, setSummaryCopied] = useState(false);
  const [priceRevision, setPriceRevision] = useState<PriceRevision | undefined>(undefined);
  const [revisionAcknowledged, setRevisionAcknowledged] = useState(false);
  const [showRevisionModal, setShowRevisionModal] = useState(false);
  const activeRequest = useRef<AbortController | null>(null);
  // Authorization-relevant terms last shown to the user. A refreshed challenge
  // that changes any of them needs renewed confirmation before it is used.
  const shownTerms = useRef<ChallengeTerms | undefined>(undefined);
  const [termChange, setTermChange] = useState<{
    challenge: ValidatedPaymentChallenge;
    changes: ReadonlyArray<ChallengeTermChange>;
  }>();
  const errorId = useId();
  const flowStateId = useId();
  // Any recorded outcome, including a finalized receipt, reopens read-only.
  // New authorization, retry, and settlement actions stay blocked.
  const paymentLocked = outcome !== undefined;
  const secondsRemaining =
    challenge === undefined ? undefined : challengeSecondsRemaining(challenge, clock);
  const isExpired = secondsRemaining !== undefined && secondsRemaining === 0;

  // Tick a clock while a challenge is live so the countdown stays accurate.
  useEffect(() => {
    if (challenge === undefined) return;
    const id = setInterval(() => setClock(Date.now()), 1_000);

    return () => clearInterval(id);
  }, [challenge]);

  useEffect(() => {
    if (source !== "api") return;
    const controller = new AbortController();
    activeRequest.current = controller;
    void readActiveWalletAccount()
      .then((account) =>
        paidFlowCoordinator.recover({
          account,
          expectedNetwork: resource.network,
          resourceId: resource.id,
          signal: controller.signal
        })
      )
      .then((recovered) => {
        if (recovered === undefined || controller.signal.aborted) return;
        setOutcome(recovered);
        setFlowState(recovered.state);
      });

    return () => controller.abort();
  }, [resource.id, source]);

  async function requestTerms() {
    setError(undefined);
    setAuthorization(undefined);
    setChallenge(undefined);
    setFlowState(undefined);
    setOutcome(undefined);
    setTermChange(undefined);
    setIsLoading(true);
    const msg = paymentAnnouncementManager.announce("Requesting payment terms...");
    if (msg) setPoliteAnnouncement(msg);
    try {
      const supported = await apiClient.getSupported();
      const expected = expectedTermsForResource(
        resource,
        supported,
        loadRuntimeConfig().defaultNetwork
      );
      const next = await requestPaymentChallenge(
        {
          headers: [["Accept", "application/json"]],
          method: "GET",
          url: resource.url
        },
        expected,
        { previousTerms: shownTerms.current }
      );
      showChallenge(next);
      const msg = paymentAnnouncementManager.announce(
        "Payment challenge terms loaded successfully."
      );
      if (msg) setPoliteAnnouncement(msg);
    } catch (caught) {
      setChallenge(undefined);
      if (caught instanceof ChallengeTermsChangedError) {
        setTermChange({ challenge: caught.challenge, changes: caught.changes });
        const alertMsg = paymentAnnouncementManager.announce(caught.message, "assertive");
        if (alertMsg) setAssertiveAnnouncement(alertMsg);
        return;
      }
      const errMessage =
        caught instanceof ChallengeError
          ? `${caught.code}: ${caught.message}`
          : "CHALLENGE_REQUEST_FAILED: The payment terms could not be verified.";
      setError(errMessage);
      const alertMsg = paymentAnnouncementManager.announce(errMessage, "assertive");
      if (alertMsg) setAssertiveAnnouncement(alertMsg);
    } finally {
      setIsLoading(false);
    }
  }

  function showChallenge(next: ValidatedPaymentChallenge) {
    shownTerms.current = challengeTerms(next);
    const revision = compareResourcePriceSnapshot(resource, next);
    setPriceRevision(revision);
    if (revision !== undefined) {
      setRevisionAcknowledged(false);
      setShowRevisionModal(true);
    } else {
      setRevisionAcknowledged(true);
    }
    setChallenge(next);
    setClock(Date.now());
  }

  /** Adopts changed terms only after the user explicitly confirms them. */
  function confirmChangedTerms() {
    if (termChange === undefined) return;
    if (isChallengeExpired(termChange.challenge)) {
      setTermChange(undefined);
      setError(
        "CHALLENGE_EXPIRED: The changed payment terms expired. Refresh terms before continuing."
      );
      return;
    }
    setTermChange(undefined);
    showChallenge(termChange.challenge);
  }

  async function authorize() {
    if (challenge === undefined || paymentLocked) return;
    if (priceRevision !== undefined && !revisionAcknowledged) {
      setShowRevisionModal(true);
      return;
    }
    // Prevent expired challenges from reaching wallet signing.
    if (isChallengeExpired(challenge)) {
      setError(
        "CHALLENGE_EXPIRED: The payment challenge expired. Refresh terms before continuing."
      );
      return;
    }
    setError(undefined);
    setAuthorization(undefined);
    setIsSigning(true);
    try {
      const account = await readActiveWalletAccount();
      if (!account) {
        setError(
          "WALLET_DISCONNECTED: Connect a Freighter account before checking payment readiness."
        );
        return;
      }
      const preflight = await checkPaymentPreflight({
        publicKey: account,
        assetCode: resource.assetCode,
        assetIssuer: resource.assetIssuer,
        requiredAmount: challenge.requirement.amount,
        network: resource.network
      });
      if (!preflight.success) {
        setAuthorization(undefined);
        setPreflightError(preflight.error);
        if (preflight.error.code !== "TRUSTLINE_REQUIRED" || resource.network !== "stellar:testnet")
          setError(preflight.error.message);
        return;
      }
      setPreflightError(undefined);
      setAuthorization(await authorizePaymentChallenge(challenge));
    } catch (caught) {
      const errMessage =
        caught instanceof AuthorizationError
          ? `${caught.code}: ${caught.message}`
          : "AUTHORIZATION_FAILED: The wallet authorization could not be created.";
      setError(errMessage);
      const alertMsg = paymentAnnouncementManager.announce(errMessage, "assertive");
      if (alertMsg) setAssertiveAnnouncement(alertMsg);
    } finally {
      setIsSigning(false);
    }
  }

  async function submitPaidRequest() {
    if (
      challenge === undefined ||
      authorization === undefined ||
      paymentLocked ||
      isPaying ||
      isSigning
    ) {
      return;
    }
    setError(undefined);
    setIsPaying(true);
    const controller = new AbortController();
    activeRequest.current = controller;
    try {
      const result = await paidFlowCoordinator.execute({
        authorization,
        challenge,
        onState: setFlowState,
        resourceId: resource.id,
        signal: controller.signal
      });
      setOutcome(result);
      setFlowState(result.state);
      const stateMsg = paymentAnnouncementManager.announce(
        `Payment state updated: ${paidFlowStateLabels[result.state]}`
      );
      if (stateMsg) setPoliteAnnouncement(stateMsg);
    } catch {
      const failMsg = "The paid request ended without a definitive outcome.";
      setOutcome({
        message: failMsg,
        state: "indeterminate"
      });
      setFlowState("indeterminate");
      const alertMsg = paymentAnnouncementManager.announce(failMsg, "assertive");
      if (alertMsg) setAssertiveAnnouncement(alertMsg);
    } finally {
      setIsPaying(false);
    }
  }

  async function resumeFinality() {
    setError(undefined);
    setIsCheckingFinality(true);
    const controller = new AbortController();
    activeRequest.current = controller;
    try {
      const recovered = await paidFlowCoordinator.recover({
        account: await readActiveWalletAccount(),
        resourceId: resource.id,
        signal: controller.signal
      });
      if (recovered === undefined || controller.signal.aborted) return;
      setOutcome(recovered);
      setFlowState(recovered.state);
    } finally {
      setIsCheckingFinality(false);
    }
  }

  /**
   * Copies the reviewed support summary (allow-listed fields only) after an
   * explicit confirmation. Signed payloads, tokens, and headers are never part
   * of the summary, and the write is refused if any secret-like text appears.
   */
  async function copySupportSummary() {
    if (challenge === undefined) return;
    try {
      const summary = challengeSupportSummary(challenge);
      assertNoSecretMaterial(summary);
      await navigator.clipboard.writeText(summary);
    } catch {
      setSummaryArmed(false);
      setSummaryCopied(false);
      setError(
        "CHALLENGE_MALFORMED: The support summary copy was blocked to avoid disclosing signed material."
      );
      return;
    }

    setSummaryArmed(false);
    setSummaryCopied(true);
    window.setTimeout(() => setSummaryCopied(false), 2_000);
  }

  // Browser back/forward must never restore an actionable stale step or
  // duplicate a payment. Drop transient signing state and restore only
  // read-safe evidence from the recovery coordinator.
  useEffect(() => {
    if (source !== "api") return;
    const controller = new AbortController();

    function handleHistoryNavigation() {
      activeRequest.current?.abort();
      shownTerms.current = undefined;
      setTermChange(undefined);
      setChallenge(undefined);
      setAuthorization(undefined);
      setError(undefined);
      setPreflightError(undefined);
      setIsSigning(false);
      setIsPaying(false);
      setIsCheckingFinality(false);
      setFlowState(undefined);
      setOutcome(undefined);
      void readActiveWalletAccount()
        .then((account) =>
          paidFlowCoordinator.recover({
            account,
            expectedNetwork: resource.network,
            resourceId: resource.id,
            signal: controller.signal
          })
        )
        .then((recovered) => {
          if (recovered === undefined || controller.signal.aborted) return;
          setOutcome(recovered);
          setFlowState(recovered.state);
        });
    }

    window.addEventListener("popstate", handleHistoryNavigation);
    window.addEventListener("pageshow", handleHistoryNavigation);
    return () => {
      controller.abort();
      window.removeEventListener("popstate", handleHistoryNavigation);
      window.removeEventListener("pageshow", handleHistoryNavigation);
    };
  }, [resource.id, resource.network, source]);

  useEffect(() => {
    if (flowState) {
      const text = paymentAnnouncementManager.announce(
        `Payment lifecycle state: ${paidFlowStateLabels[flowState]}`
      );
      if (text) setPoliteAnnouncement(text);
    }
  }, [flowState]);

  return (
    <Card>
      <div aria-live="polite" aria-atomic="true" className="sr-only" role="status">
        {politeAnnouncement}
      </div>
      <div aria-live="assertive" aria-atomic="true" className="sr-only" role="alert">
        {assertiveAnnouncement}
      </div>
      <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-lg font-semibold text-slate-950">Endpoint payment challenge</h2>
          <p className="mt-1 text-sm text-slate-600">
            Terms decoded from the resource&apos;s canonical PAYMENT-REQUIRED header.
          </p>
        </div>
        {source === "api" ? (
          <Button
            disabled={isLoading || isPaying || paymentLocked}
            onClick={() => void requestTerms()}
            type="button"
            aria-describedby={error !== undefined ? errorId : undefined}
          >
            <ShieldCheck aria-hidden="true" className="h-4 w-4" />
            {isLoading ? "Requesting" : challenge === undefined ? "Request terms" : "Refresh terms"}
          </Button>
        ) : (
          <Badge tone="warning">Unavailable in demo mode</Badge>
        )}
      </CardHeader>
      <CardBody>
        {error !== undefined ? (
          <div
            className="rounded-md border border-red-200 bg-red-50 p-4 text-sm text-red-800"
            id={errorId}
            role="alert"
            tabIndex={-1}
          >
            {error}
          </div>
        ) : termChange !== undefined ? (
          <ChangedTermsConfirmation
            changes={termChange.changes}
            onCancel={() => setTermChange(undefined)}
            onConfirm={confirmChangedTerms}
          />
        ) : challenge === undefined ? (
          <p className="text-sm leading-6 text-slate-600">
            {source === "api"
              ? "Request the endpoint challenge to verify its current payment terms."
              : "Demo catalog entries do not issue live payment challenges."}
          </p>
        ) : (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone="success">Validated x402 v2 exact</Badge>
              {secondsRemaining !== undefined && !isExpired ? (
                <span
                  className={
                    secondsRemaining <= 30
                      ? "text-xs font-medium text-amber-700"
                      : "text-xs text-slate-500"
                  }
                  aria-live="off"
                  aria-label={`Challenge expires in ${secondsRemaining} seconds`}
                  role="timer"
                >
                  Expires in {secondsRemaining}s
                </span>
              ) : (
                <span className="text-xs text-slate-500">
                  Expires {new Date(challenge.expiresAt).toLocaleString()}
                </span>
              )}
            </div>
            {secondsRemaining !== undefined && secondsRemaining <= 30 && !isExpired ? (
              <div
                className="rounded-md border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800"
                role="alert"
              >
                Challenge expires in {secondsRemaining} second{secondsRemaining === 1 ? "" : "s"}.
                Refresh terms to continue.
              </div>
            ) : null}
            {isExpired ? (
              <div
                className="rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-800"
                role="alert"
              >
                This challenge has expired. Refresh terms to request a new one.
              </div>
            ) : null}
            {preflightError?.code === "TRUSTLINE_REQUIRED" &&
            resource.network === "stellar:testnet" ? (
              <div
                className="rounded-md border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950"
                role="alert"
              >
                <p className="font-semibold">
                  Testnet trustline required for {preflightError.assetCode}.
                </p>
                <p className="mt-1 break-all">Issuer: {preflightError.assetIssuer}</p>
                <ol className="mt-2 list-decimal space-y-1 pl-5">
                  <li>Verify that this issuer is the intended asset.</li>
                  <li>
                    In Freighter, switch to Stellar Testnet and use Manage Assets to add the
                    verified asset. Review and approve inside the wallet.
                  </li>
                  <li>
                    Return and choose “Check again and authorize”; preflight runs again before
                    signing. Canceling keeps payment blocked.
                  </li>
                </ol>
                <a
                  className="mt-3 inline-flex min-h-9 items-center gap-2 rounded-md border border-amber-400 px-3 py-2 font-medium hover:bg-amber-100"
                  href={
                    "https://stellar.expert/explorer/testnet/asset/" +
                    encodeURIComponent(preflightError.assetCode) +
                    "-" +
                    encodeURIComponent(preflightError.assetIssuer)
                  }
                  rel="noreferrer"
                  target="_blank"
                >
                  <ExternalLink aria-hidden="true" className="h-4 w-4" />
                  Verify testnet asset
                </a>
                <Button
                  className="ml-2 mt-3"
                  disabled={isSigning || isExpired}
                  onClick={() => void authorize()}
                  type="button"
                  variant="secondary"
                >
                  Check again and authorize
                </Button>
              </div>
            ) : null}
            <dl className="grid gap-4 text-sm md:grid-cols-2 xl:grid-cols-3">
              {challengeDetailFields(challenge).map((field) => (
                <DetailField
                  displayLimit={
                    field.id === "resourceUrl" ? METADATA_DISPLAY_LIMITS.url : undefined
                  }
                  field={field}
                  key={field.id}
                />
              ))}
            </dl>
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
              <Button
                onClick={() => {
                  setSummaryCopied(false);
                  if (summaryArmed) {
                    void copySupportSummary();
                    return;
                  }
                  setSummaryArmed(true);
                }}
                type="button"
                variant="secondary"
              >
                <ShieldCheck aria-hidden="true" className="h-4 w-4" />
                {summaryCopied
                  ? "Copied support summary"
                  : summaryArmed
                    ? "Confirm copy support summary"
                    : "Copy support summary"}
              </Button>
              <p className="text-xs text-slate-500">
                The summary contains reviewed terms only: network, asset, amount, pay-to address,
                expiry, and challenge identifier. Signed payloads and headers are never included.
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-4">
              {authorization === undefined ? (
                <span className="text-sm text-slate-600">
                  Authorize with a Freighter payer account.
                </span>
              ) : (
                <div className="flex flex-wrap items-center gap-2">
                  <Badge tone="success">Payment authorization ready</Badge>
                  <span className="break-all text-xs text-slate-500">{authorization.account}</span>
                  {outcome?.accountBinding?.status === "changed" ? (
                    <Badge tone="warning">Initiating account inactive</Badge>
                  ) : null}
                </div>
              )}
              {paymentLocked ? (
                <span className="text-sm text-slate-600">
                  This payment receipt is read-only. Refresh the page or open a new flow to pay
                  again.
                </span>
              ) : authorization === undefined ? (
                <Button
                  disabled={isSigning || isExpired || paymentLocked}
                  onClick={() => void authorize()}
                  type="button"
                  aria-describedby={isExpired ? errorId : undefined}
                >
                  <WalletCards aria-hidden="true" className="h-4 w-4" />
                  {isSigning ? "Checking wallet" : "Authorize payment"}
                </Button>
              ) : (
                <Button
                  disabled={isPaying || isSigning || paymentLocked}
                  onClick={() => void submitPaidRequest()}
                  type="button"
                  aria-busy={isPaying}
                >
                  <ShieldCheck aria-hidden="true" className="h-4 w-4" />
                  {isPaying ? "Submitting" : "Submit paid request"}
                </Button>
              )}
            </div>
          </div>
        )}
        {flowState !== undefined ? (
          <div
            aria-live="polite"
            className="mt-4 border-t border-slate-200 pt-4"
            id={flowStateId}
            role="status"
          >
            <Badge tone={flowTone(flowState)}>{paidFlowStateLabels[flowState]}</Badge>
          </div>
        ) : null}
        {outcome?.accountBinding?.status === "changed" ? (
          <div
            className="mt-4 rounded-md border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800"
            role="alert"
            aria-live="assertive"
          >
            This pending payment was authorized by{" "}
            <span className="break-all font-medium">
              {outcome.accountBinding.initiatingAccount}
            </span>
            . New payment actions are blocked while a different account is active; receipt recovery
            stays read-only until you switch back to the initiating account.
          </div>
        ) : null}
        {outcome?.state === "confirmed" && challenge === undefined ? (
          <div className="mt-4 rounded-md border border-slate-200 bg-slate-50 p-3 text-sm text-slate-700">
            This payment receipt is read-only. Refresh the page or open a new flow to pay again.
          </div>
        ) : null}
        {outcome?.state === "pending" ? (
          <div className="mt-4 flex flex-wrap items-center gap-3 border-t border-slate-200 pt-4">
            <Button
              disabled={isCheckingFinality}
              onClick={() => void resumeFinality()}
              type="button"
              variant="secondary"
              aria-busy={isCheckingFinality}
            >
              <RefreshCw aria-hidden="true" className="h-4 w-4" />
              {isCheckingFinality ? "Checking finality" : "Resume receipt check"}
            </Button>
            <span className="text-xs text-slate-500">
              {outcome.receiptLookupAttempts === undefined
                ? "Receipt lookups pause while this tab is hidden."
                : `${outcome.receiptLookupAttempts} receipt ${
                    outcome.receiptLookupAttempts === 1 ? "check" : "checks"
                  } completed. Lookups pause while this tab is hidden.`}
            </span>
          </div>
        ) : null}
        {outcome !== undefined ? <PaymentOutcome outcome={outcome} /> : null}
      </CardBody>
      {priceRevision !== undefined ? (
        <PriceRevisionWarningModal
          open={showRevisionModal}
          revision={priceRevision}
          onClose={() => setShowRevisionModal(false)}
          onAcknowledge={() => {
            setRevisionAcknowledged(true);
            setShowRevisionModal(false);
          }}
        />
      ) : null}
    </Card>
  );
}

/**
 * Renewed confirmation for a retried challenge whose authorization-relevant
 * terms changed. Every changed field is listed with its previous and new
 * value; nothing can be authorized until the user accepts the new terms.
 */
function ChangedTermsConfirmation({
  changes,
  onCancel,
  onConfirm
}: {
  changes: ReadonlyArray<ChallengeTermChange>;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const headingId = useId();

  return (
    <section
      aria-labelledby={headingId}
      className="rounded-md border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950"
      role="alert"
    >
      <h3 className="font-semibold" id={headingId}>
        The payment terms changed since you last reviewed them
      </h3>
      <p className="mt-1">
        The previous terms cannot be reused. Confirm the new terms to continue, or cancel to keep
        payment blocked.
      </p>
      <dl className="mt-3 space-y-3">
        {changes.map((change) => (
          <div className="min-w-0" key={change.field}>
            <dt className="font-medium">{change.label}</dt>
            <dd className="mt-1 grid gap-1 sm:grid-cols-[auto_1fr] sm:gap-x-2">
              <span className="text-amber-800">Previous</span>
              <span className="break-all line-through decoration-amber-700">
                {revealDirectionalControls(change.previous)}
              </span>
              <span className="text-amber-800">New</span>
              <span className="break-all font-semibold">
                {revealDirectionalControls(change.next)}
              </span>
            </dd>
          </div>
        ))}
      </dl>
      <div className="mt-4 flex flex-wrap gap-2">
        <Button onClick={onConfirm} type="button">
          <ShieldCheck aria-hidden="true" className="h-4 w-4" />
          Confirm new terms
        </Button>
        <Button onClick={onCancel} type="button" variant="secondary">
          Cancel
        </Button>
      </div>
    </section>
  );
}

function PaymentOutcome({ outcome }: { outcome: PaidFlowOutcome }) {
  const transactionHash = outcome.transactionHash;
  const network = outcome.receipt?.network ?? outcome.settlement?.network;
  const hasValidationErrors = (outcome.validationErrors?.length ?? 0) > 0;

  return (
    <div className="space-y-4 border-t border-slate-200 pt-4">
      <p className="text-sm leading-6 text-slate-700">{outcome.message}</p>

      {hasValidationErrors ? (
        <div
          className="rounded-md border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800"
          role="alert"
          aria-live="polite"
        >
          <h3 className="mb-2 font-semibold">Receipt evidence validation warnings</h3>
          <ul className="space-y-1">
            {outcome.validationErrors?.map((error, index) => (
              <li key={index} className="flex items-start gap-2">
                <span className="mt-0.5 inline-block h-1.5 w-1.5 flex-shrink-0 rounded-full bg-amber-600" />
                <span>{error}</span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {outcome.receipt !== undefined ? (
        <dl className="grid gap-4 text-sm md:grid-cols-2 xl:grid-cols-3">
          <Field label="Receipt" value={outcome.receipt.id} wrap />
          <Field label="Receipt status" value={outcome.receipt.status} />
          <Field label="Ledger" value={String(outcome.receipt.ledger ?? "Pending")} />
          {outcome.receipt.amount !== undefined ? (
            <Field label="Amount" value={outcome.receipt.amount} />
          ) : null}
          {outcome.receipt.assetCode !== undefined ? (
            <Field label="Asset" value={outcome.receipt.assetCode} />
          ) : null}
          {outcome.receipt.network !== undefined ? (
            <Field label="Network" value={outcome.receipt.network} />
          ) : null}
        </dl>
      ) : null}
      {transactionHash !== undefined && network !== undefined ? (
        <a
          className="inline-flex min-h-10 items-center gap-2 rounded-md border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-900 shadow-sm hover:bg-slate-50"
          href={explorerTransactionUrl(network, transactionHash) ?? undefined}
          rel="noreferrer"
          target="_blank"
          aria-label={`View Stellar transaction ${transactionHash} on the block explorer (opens in a new tab)`}
        >
          <ExternalLink aria-hidden="true" className="h-4 w-4" />
          Stellar transaction
        </a>
      ) : null}
      {outcome.paidResponse !== undefined ? (
        <PaidResponseView response={outcome.paidResponse} />
      ) : null}
    </div>
  );
}

function flowTone(state: PaidFlowState) {
  if (state === "confirmed") return "success" as const;
  if (state === "rejected") return "danger" as const;
  if (state === "pending" || state === "indeterminate") return "warning" as const;
  return "info" as const;
}

function Field({ label, value, wrap = false }: { label: string; value: string; wrap?: boolean }) {
  return (
    <div className="min-w-0">
      <dt className="text-slate-500">{label}</dt>
      <dd
        className={
          wrap ? "mt-1 break-all font-medium text-slate-900" : "mt-1 font-medium text-slate-900"
        }
      >
        {value}
      </dd>
    </div>
  );
}
