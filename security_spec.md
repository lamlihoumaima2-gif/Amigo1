# AMIGO1 Security Specification

## 1. Data Invariants
1. **Owner-Only PII Isolation**: `/users/{userId}` stores personal information (`email`, `phone`, `postalCode`, `postalAddress`). Only the authenticated, email-verified user whose `request.auth.uid == userId` may `get`, `create`, or `update` their document. `list` and `delete` are denied to prevent scraping or accidental profile loss.
2. **Identity Integrity**: On `create`, `uid` must match `request.auth.uid` and `userId`, and `email` must match `request.auth.token.email`. On `update`, `uid`, `email`, and `createdAt` are immutable.
3. **Strict Schema & Bounds**: Unknown shadow fields are blocked via `hasOnly()`. All strings have strict min/max lengths matching `firebase-blueprint.json` (`fullName`: 1–120, `phone`: 0–40, `postalCode`: 0–24, `postalAddress`: 0–300, `email`: 3–254).
4. **Temporal Integrity**: `createdAt` and `updatedAt` must equal `request.time`.
5. **Path Hardening**: Document ID `userId` and `linkId` must match `^[a-zA-Z0-9_\-]+$` and be at most 128 characters.
6. **Connected Links Isolation (`/users/{userId}/links/{linkId}`)**: Only the email-verified owner (`request.auth.uid == userId` and `uid == request.auth.uid`) may `get`, `list` (enforcing `resource.data.uid == request.auth.uid`), `create`, `update`, or `delete` their connected app/page links. `url` must start with `http://` or `https://` (`maxLength: 500`), `kind` must be `'app'` or `'page'`, `name` 1–120, `notes` 0–500, and `uid`/`createdAt` remain immutable on update.

## 2. The "Dirty Dozen" Payloads (Expected: `PERMISSION_DENIED`)
1. **Unauthenticated read**: `GET /users/alice123` with no auth token.
2. **Cross-user PII read**: `GET /users/alice123` authenticated as `bob456`.
3. **Collection scraping**: `LIST /users` authenticated as `alice123`, or `LIST /users/alice123/links` authenticated as `bob456`.
4. **Unverified email write**: `CREATE /users/alice123` or `CREATE /users/alice123/links/lnk1` with `email_verified: false`.
5. **UID spoofing on create**: `CREATE /users/alice123` or `links/lnk1` with `{ uid: "bob456", ... }`.
6. **Email spoofing on create**: `CREATE /users/alice123` with `{ email: "admin@example.com", ... }` while token email is `alice@example.com`.
7. **Shadow field injection on create**: `CREATE` including `{ isAdmin: true }`.
8. **Shadow field injection on update**: `UPDATE` adding `{ role: "admin" }`.
9. **Immutable field tampering**: `UPDATE` modifying `createdAt`, `uid`, or `email`.
10. **Client-forged timestamp**: `CREATE` with `createdAt: "2020-01-01T00:00:00Z"` instead of `serverTimestamp()`.
11. **Oversized/invalid payload poisoning**: `UPDATE /users/alice123` with `postalAddress` length 500, or `ConnectedLink` with `javascript:alert(1)` URL or invalid `kind`.
12. **ID poisoning**: `CREATE /users/../../admin$bad` or `/links/bad$id` violating `^[a-zA-Z0-9_\-]+$`.
