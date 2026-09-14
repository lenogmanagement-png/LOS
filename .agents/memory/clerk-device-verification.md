---
name: Clerk device verification
description: Login deliberately skips Clerk's emailed device-verification code; don't reintroduce it.
---
Lenog's login has no emailed verification code, by the owner's decision on 2026-09-14.

**Why:** Clerk's Device Trust asked every account for an email code on each new device, and it can't be switched off for Replit-managed Clerk. The login page now posts to `/api/auth/password-sign-in`, which verifies the password with Clerk's Backend API and returns a one-time sign-in token that the page redeems with `signIn.ticket()`.

**How to apply:** Don't restore `signIn.password()` or the verification-code step in the login page without the owner's say-so. Because the ticket bypasses Clerk's attempt protection, keep the per-email lockout (`sign_in_attempts`) and per-network limit in `artifacts/api-server/src/routes/sign-in.ts`, and keep refusing banned, locked, or unregistered accounts there.
