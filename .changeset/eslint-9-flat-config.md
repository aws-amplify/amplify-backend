---
'@aws-amplify/ai-constructs': none
'@aws-amplify/backend': none
'@aws-amplify/backend-auth': none
'@aws-amplify/backend-cli': none
'@aws-amplify/backend-deployer': none
'@aws-amplify/backend-function': none
'@aws-amplify/backend-notifications': none
'@aws-amplify/cli-core': none
'@aws-amplify/client-config': none
'@aws-amplify/eslint-plugin-amplify-backend-rules': none
'@aws-amplify/model-generator': none
'@aws-amplify/platform-core': none
'create-amplify': none
---

Move the repository lint setup from ESLint 8 (end of life) to ESLint 9 with a flat config (`eslint.config.mjs`). The per-directory `.eslintrc.json` files are folded into the root config. No runtime code changes.
