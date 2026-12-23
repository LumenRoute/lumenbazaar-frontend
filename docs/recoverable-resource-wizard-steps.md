# Recoverable resource wizard step URLs

Wizard steps use the canonical `step` query parameter on `/seller/new-resource`, for example `?step=pricing`. Reload and browser history restore the current valid step. Malformed or inaccessible steps redirect to the nearest accessible step. Draft values are never written to the URL.
