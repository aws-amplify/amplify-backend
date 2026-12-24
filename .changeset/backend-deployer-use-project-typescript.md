---
'@aws-amplify/backend-deployer': patch
---

Type-check the backend with the project's own TypeScript again when it exposes the JavaScript Compiler API (TypeScript 5.x and 6.x), so large schemas that pass the project's `tsc` no longer fail deployment. The bundled TypeScript is used only when the project has none or has TypeScript 7.
