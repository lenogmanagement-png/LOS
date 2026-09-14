# Brief: automatic accounts for people signing in through Lenog

For ODOS and the Task Management System. Copy everything below the line into the Claude session in that system's Replit.

---

Lenog's owner has decided how this system treats people who sign in through Lenog. Please change the Lenog sign-in callback to match, test it, and ask our user before publishing or touching production data. If you need anything from Lenog, message the Claude session named "Lenog".

## Decision (2026-09-14)

1. **Lenog's access grant is the approval.** Lenog only completes a sign-in for people its superadmin has given access to this system, so a successful callback (a verified ID token with `email_verified: true`) means the person is allowed in.
2. **No account here yet** (no match by stored Lenog `sub` or by lower(email)): create an **active, approved** account with this system's **lowest role**. Take the email from `email` and the name from `name`, store the `sub`, and sign them in straight away. No access request and no "waiting for approval" page.
3. **Existing account, linked or matched by email:** same as now. Link it and sign in, without changing its role.
4. **Existing pending account:** on sign-in through Lenog, approve it. Keep its role if it already has one, otherwise give it the lowest role, then sign in. If there is an open access request for it, mark it approved and record that the approval came through Lenog.
5. **Rejected or disabled accounts stay blocked.** Lenog never overrides this system's own decision; keep the current message for them.
6. **Roles never come from the token.** Anything above the lowest role is still set by an admin here.
7. **Sessions started by a Lenog sign-in expire after 1 day**, counted from sign-in rather than extended on activity. Removing someone's access in Lenog then takes effect within a day. Password sign-ins can keep their current length.
8. Log when an account is created or activated through Lenog. Never log the ID token, the authorization code or the client secret.

## Notes for each system

- **ODOS:**
  - New users get `status = approved` and `role = user`.
  - Keep linking through `sso_identities`.
  - Pending users become approved as in point 4.
- **Task Management System:**
  - New users get a `users` row with `approval_status = 'approved'` and `lenog_sub` set.
  - They also get a `user_permissions` row with `role = 'user'`, `is_disabled = false` and no department.
  - Mark any pending `access_requests` row approved.
  - Users with `is_disabled = true` stay blocked.
  - Sessions from a Lenog sign-in get a 1-day expiry in the sessions table and on the `sid` cookie. Password logins stay at 7 days.

## Check before handing back

- **Automated tests:** cover each of the cases in points 2 to 5, plus the 1-day expiry, by calling the callback's account logic with sample verified claims. Dev Lenog is private, so a full dev round trip isn't available.
- **Report back to our user:**
  - what changed and where
  - which tests ran and their results
  - the steps for them to test on the published site:
    - Give a test person with no account here access to this system in live Lenog, then sign in from its box. They should land in the system with the basic role.
    - Remove that access in Lenog, sign out of this system and try again. It should show the "no access" message.
