---
'@aws-amplify/backend-function': minor
---

Add a `bundling.sourceMap` option to `defineFunction`. It defaults to `true`, which keeps the current behavior. Set it to `false` to skip source map generation and reduce the size of the deployed function code.
