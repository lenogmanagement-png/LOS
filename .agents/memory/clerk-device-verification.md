---
name: Clerk device verification
description: Verified accounts may still need an email challenge on a new device.
---
Do not treat an additional sign-in challenge as an unverified account.

**Why:** An admin-provisioned account can have a verified email, a valid password, and no configured MFA while Clerk still requires device trust.

**How to apply:** Preserve the security challenge and handle the SDK's `needs_client_trust` state in custom login forms. Account verification and password checks alone do not confirm a complete browser sign-in.