# Schema lint feedback

`lintSchema` and `lintResourceSchemas` in `src/components/resources/schema-utils.ts` produce bounded findings with JSON Pointer paths, rule ids, and severity. Blocking errors prevent moving from Metadata and prevent publication. Warnings stay visible and never change the schema.
