# Paid Response Media Types

Source: `src/services/x402/media-type.ts`, `src/components/resources/paid-response-view.tsx`

A paid response is rendered only through the renderer its media type allows,
after the received `Content-Type` is compared with the type the resource
declared in its payment challenge (`resource.mimeType`) and with the request's
`Accept` header.

| Received type                                                                           | Renderer                     |
| --------------------------------------------------------------------------------------- | ---------------------------- |
| `application/json`, any `+json` suffix (e.g. `application/problem+json`)                | JSON, pretty-printed as text |
| `text/plain`, `text/csv`                                                                | Text, at most 64 KiB inline  |
| Everything else, including `text/html`, `image/svg+xml`, XML, binary, and unknown types | Download only                |

Parsing is deterministic: type, subtype, and parameter names are
case-insensitive, quoted parameters are unquoted, and parameters such as
`charset` never change the renderer.

## Warnings and fallbacks

| Condition                                                    | Result                 |
| ------------------------------------------------------------ | ---------------------- |
| No `Content-Type` header                                     | Warning, download only |
| Malformed `Content-Type`                                     | Warning, download only |
| Declared and received types differ but use the same renderer | Warning, rendered      |
| Declared and received types need different renderers         | Warning, download only |
| Response is outside the request's `Accept` ranges            | Warning                |
| Charset other than UTF-8                                     | Warning, download only |
| Body is not valid UTF-8, or JSON does not parse              | Warning, download only |

Rendered content is always escaped text inside a `<pre>`, so it cannot add
active markup. The download fallback saves the raw bytes as
`application/octet-stream` with a download attribute, so the browser never
interprets them. Responses above 10 MiB are not kept for download.
