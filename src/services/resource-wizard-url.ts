import { lintResourceSchemas } from "@/components/resources/schema-utils";
import type { ResourceDraft } from "@/services/resource-creation";

export type WizardStep = "basic-info" | "pricing" | "metadata" | "snippets" | "review" | "publish";

export const BASIC_WIZARD_STEP: WizardStep = "basic-info";
export const WIZARD_STEP_PARAM = "step";
export const WIZARD_STEP_IDS: readonly WizardStep[] = [
  "basic-info",
  "pricing",
  "metadata",
  "snippets",
  "review",
  "publish"
];

const WIZARD_STEP_SET = new Set<string>(WIZARD_STEP_IDS);

export function isWizardStepId(value: string | null | undefined): value is WizardStep {
  return value !== null && value !== undefined && WIZARD_STEP_SET.has(value);
}

function isBasicInfoComplete(draft: ResourceDraft) {
  return (
    draft.name.trim().length > 0 &&
    draft.description.trim().length > 0 &&
    (draft.type === "http" || draft.type === "mcp") &&
    /^https?:\/\/\S+$/i.test(draft.url.trim()) &&
    draft.routeTemplate.trim().length > 0
  );
}

function isPricingComplete(draft: ResourceDraft) {
  return (
    isBasicInfoComplete(draft) &&
    draft.network !== undefined &&
    (draft.assetCode ?? "").trim().length > 0 &&
    (draft.amount ?? "").trim().length > 0 &&
    (draft.payTo ?? "").trim().length > 0
  );
}

function isMetadataComplete(draft: ResourceDraft) {
  if (!isPricingComplete(draft) || !draft.inputSchema || !draft.outputSchema) {
    return false;
  }

  const inputType = draft.inputSchema.type;
  const outputType = draft.outputSchema.type;
  if (inputType !== "object" || outputType !== "object") {
    return false;
  }

  return (
    lintResourceSchemas(draft.inputSchema, draft.outputSchema).filter(
      (finding) => finding.severity === "error"
    ).length === 0
  );
}

function isStepAccessible(step: WizardStep, draft: ResourceDraft): boolean {
  switch (step) {
    case "basic-info":
      return true;
    case "pricing":
      return isBasicInfoComplete(draft);
    case "metadata":
      return isPricingComplete(draft);
    case "snippets":
      return isMetadataComplete(draft);
    case "review":
    case "publish":
      return isMetadataComplete(draft);
    default:
      return false;
  }
}

export type ResolvedWizardStep = {
  step: WizardStep;
  redirected: boolean;
};

/**
 * Resolves a requested step against the draft prerequisites. Malformed or
 * inaccessible steps redirect to the nearest accessible step at or before the
 * request, or to the first step when none is accessible.
 */
export function resolveWizardStep(
  requested: string | null | undefined,
  draft: ResourceDraft,
  steps: ReadonlyArray<{ id: WizardStep }>
): ResolvedWizardStep {
  if (steps.length === 0) {
    return { redirected: false, step: BASIC_WIZARD_STEP };
  }

  const requestedIndex = isWizardStepId(requested)
    ? steps.findIndex((step) => step.id === requested)
    : -1;

  if (requestedIndex === -1) {
    return { redirected: true, step: steps[0]!.id };
  }

  for (let index = requestedIndex; index >= 0; index -= 1) {
    const candidate = steps[index]!.id;
    if (isStepAccessible(candidate, draft)) {
      return { redirected: candidate !== requested, step: candidate };
    }
  }

  return { redirected: steps[requestedIndex]?.id !== steps[0]!.id, step: steps[0]!.id };
}

export function readWizardStepFromSearch(search: string): string | null {
  const params = new URLSearchParams(search.startsWith("?") ? search.slice(1) : search);
  return params.get(WIZARD_STEP_PARAM);
}

/**
 * Builds a query string with only the canonical step id updated. No draft
 * values are ever written to the URL.
 */
export function withWizardStepQuery(search: string, step: WizardStep): string {
  const params = new URLSearchParams(search.startsWith("?") ? search.slice(1) : search);
  params.set(WIZARD_STEP_PARAM, step);
  return params.toString();
}

export function withWizardStepUrl(pathname: string, search: string, step: WizardStep): string {
  const query = withWizardStepQuery(search, step);
  return `${pathname}${query ? `?${query}` : ""}`;
}
