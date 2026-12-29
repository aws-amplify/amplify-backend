---
'@aws-amplify/auth-construct': minor
'@aws-amplify/backend-auth': minor
'@aws-amplify/backend': minor
---

Add a managedLogin option to externalProviders that serves the user pool domain with Cognito managed login and assigns the app client a default branding style. The user pool domain now always sets ManagedLoginVersion (1 unless managedLogin is true)
