---
'@aws-amplify/backend-output-schemas': patch
'@aws-amplify/client-config': patch
---

Export bucketSchema and BucketOutput type from storage output schemas, and make the per-path access roles in bucketSchema optional to match the storage outputs that backend-storage writes. Validate the storage buckets output at runtime in the client config contributor instead of relying on inline type duplication, and throw an InvalidStorageBucketsOutputFault when it is malformed.
