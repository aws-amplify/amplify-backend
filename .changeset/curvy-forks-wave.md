---
'@aws-amplify/backend': patch
'@aws-amplify/backend-data': patch
---

Require `@aws-amplify/data-schema` 1.25.4 or later in the 1.x line so existing lockfiles can resolve Claude Sonnet 4.6 and Claude Opus 4.6 through `a.ai.model` when updating the backend. Align the backend-data test dependency with this minimum.
