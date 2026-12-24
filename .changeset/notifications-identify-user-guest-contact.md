---
'@aws-amplify/backend-notifications': patch
---

`POST /identify-user` now rejects `userProfile.email` and `userProfile.phone` (HTTP 403) when the caller is an unauthenticated (guest) Identity Pool identity. Other profile fields from guests are unchanged.
