---
'@aws-amplify/backend-deployer': patch
---

Require `@aws-cdk/toolkit-lib` ^1.44.0 so that hotswap planning uses the cached `ListStackResources` calls from aws/aws-cdk-cli#2040, which cuts planning time on large stacks.

Upgrading `@aws-amplify/backend-deployer` (or `@aws-amplify/backend-cli`) now forces `@aws-cdk/toolkit-lib` 1.44.0 or later, even when an existing lockfile pinned an older version.
