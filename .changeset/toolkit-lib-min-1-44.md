---
'@aws-amplify/backend-deployer': patch
---

Require `@aws-cdk/toolkit-lib` ^1.44.0 so that hotswap planning uses the cached `ListStackResources` calls from aws/aws-cdk-cli#2040, which cuts planning time on large stacks.
