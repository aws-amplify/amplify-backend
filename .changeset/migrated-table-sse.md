---
'@aws-amplify/backend': patch
'@aws-amplify/backend-data': patch
---

Add an optional `sseEnabled` property to `migratedAmplifyGen1DynamoDbTableMappings` entries. Set it to `true` when the Gen 1 tables for that branch use server-side encryption, so the imported table definitions match the existing tables.
