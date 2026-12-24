---
'@aws-amplify/backend-output-schemas': major
'@aws-amplify/platform-core': major
'@aws-amplify/cli-core': major
'@aws-amplify/backend-cli': minor
'@aws-amplify/client-config': minor
'@aws-amplify/deployed-backend-client': minor
---

Upgrade zod from 3.25.17 to ^4.6.6.

`@aws-amplify/backend-output-schemas` now lists zod as a regular dependency instead of a peer dependency,
so every Amplify package uses the zod version it was written for, and apps keep their own zod version (3 or 4) for their frontend code.
Apps that do not import zod schemas or zod types from Amplify packages need no change.

BREAKING CHANGE: `@aws-amplify/backend-output-schemas`, `@aws-amplify/platform-core` and `@aws-amplify/cli-core` expose zod 4 schemas and types in their public API
(for example `unifiedBackendOutputSchema`, `ZodSchemaTypedConfigurationFile`, `TypedConfigurationFileFactory.getInstance` and `noticesManifestSchema`).
Code that imports these schemas or types, composes them with its own schemas, or passes its own schemas to them must use zod `^4.6.6`.
`TypedConfigurationFileFactory.getInstance` now throws `TypedConfigurationFileSchemaMismatchFault` when the same file is requested with a different schema instance.
