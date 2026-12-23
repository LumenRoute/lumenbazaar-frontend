# Client-side response size limits

Every `LumenBazaarApiClient` call names its operation. Before parsing, the client checks the response body against that operation's byte budget. The budgets are in `src/services/api/response-budget.ts` (`RESPONSE_BYTE_BUDGETS`).

| Operation group                                    | Budget  |
| -------------------------------------------------- | ------- |
| health, version                                    | 16 KiB  |
| readiness, supported kinds, networks               | 64 KiB  |
| seller writes, domain verification, reachability   | 64 KiB  |
| verify, settle, receipts                           | 128 KiB |
| capabilities (MCP metadata), validation, unpublish | 256 KiB |
| single resource, resource create                   | 512 KiB |
| conformance runs                                   | 1 MiB   |
| resource lists and discovery search                | 2 MiB   |
| error bodies (any operation)                       | 64 KiB  |

## Enforcement

- **Declared size:** a `Content-Length` larger than the budget is rejected before any of the body is read.
- **Bytes received:** the body is read as a stream. Reading is cancelled as soon as the bytes received pass the budget. A missing, invalid (`abc`, `-1`, `1e3`, several values) or understated `Content-Length` therefore cannot get an oversized body parsed.
- **Over-budget result:** the client throws an `ApiClientError` with code `RESPONSE_TOO_LARGE` and `details: { operation, limitBytes }`. The message names only the operation and the limit, for example "The getResource response exceeded the 512 KiB size limit." It never contains response content.
- **Where the error surfaces:**
  - Resource detail shows it as `INVALID_RESPONSE`.
  - The MCP tool catalog shows it as unavailable metadata.

Paid x402 response downloads keep their own limit (`PAID_RESPONSE_DOWNLOAD_LIMIT`, 10 MiB) in `src/services/x402/paid-flow.ts`.

## Changing a budget

Raise a budget only when the backend contract legitimately grows. Keep the budget close to the largest real response: it is a safety bound, not a pagination mechanism.
