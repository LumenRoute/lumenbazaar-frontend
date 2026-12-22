# Payment Challenge Retry Fingerprint

Source: `src/services/x402/challenge.ts`, `src/components/resources/payment-challenge-panel.tsx`

When the user refreshes or retries payment terms, the new x402 challenge is
compared with the terms last shown to them. A change to any
authorization-relevant term cannot be authorized silently.

Authorization-relevant terms: network, asset contract, atomic amount, pay-to
address, and the canonical resource URL.

`challengeTermsFingerprint` writes these fields in a fixed order, so key order,
`accepts` order, `extra`, and `extensions` in the received challenge cannot
change it. `diffChallengeTerms` lists each changed field with its previous and
new value.

## Retry behavior

- **Unchanged terms:** the refreshed challenge replaces the old one and follows
  the normal path (wallet authorization is still required as usual).
- **Changed terms:** `requestPaymentChallenge` throws
  `ChallengeTermsChangedError` (`CHALLENGE_CHANGED`) with the fresh, fully
  validated challenge and every changed field. The panel shows a confirmation
  view listing each change (previous and new value). No challenge is active,
  so nothing can be authorized until the user chooses **Confirm new terms**.
  **Cancel** keeps payment blocked, and the next refresh is compared with the
  same previously shown terms. Confirming an expired challenge is refused.

Browser history navigation clears the shown terms together with the rest of
the transient payment state.
