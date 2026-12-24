---
'@aws-amplify/form-generator': patch
---

Remove the unused `node-fetch` dependency from the form generator. This removes one source of the `node-domexception` deprecation warning.
