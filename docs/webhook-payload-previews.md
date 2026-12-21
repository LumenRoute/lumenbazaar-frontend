# Webhook payload previews

The seller dashboard renders sanitized payload examples for each supported webhook event and published schema version (`src/services/webhook-payload-previews.ts`). Secret, signature, and sensitive payment fields are masked. Unsupported events or versions show a clear error and no preview.
