# Schema lint feedback

`lintSchema` and `lintResourceSchemas` in `src/components/resources/schema-utils.ts` produce bounded findings with JSON Pointer paths, rule ids, and severity. Blocking errors prevent moving from Metadata and prevent publication. Warnings stay visible and never change the schema.

## Bidirectional text

Resource names, descriptions, and schemas are untrusted text that can mix left-to-right and right-to-left scripts. `src/lib/bidi.ts` and `BidiText` keep that text from reordering what surrounds it:

- `BidiText` isolates a value with `<bdi>`. With `inspect` it also shows hidden direction controls as markers such as `[U+202E]`.
- Lint messages isolate right-to-left field names and show hidden controls as markers.
- `prettyJson` writes hidden controls as JSON escapes such as `\u202e`. The JSON parses back to the same value, so copying and editing lose nothing.
- The resource wizard names any hidden controls it finds. It never removes them from the stored value.
