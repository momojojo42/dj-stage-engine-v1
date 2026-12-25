# Firestore Security Specification (Phase 0 — Payload-First TDD)

## 1. Data Invariants

1. **Zero Blanket Access**: Every collection (`djProfiles`, `stagePresets`, `assetCatalog`, `progressLogs`) is strictly owner-scoped (`ownerId == request.auth.uid` or `{uid} == request.auth.uid`) with verified email required for all writes (`request.auth.token.email_verified == true`), plus an explicit verified admin override (`zhoumi@42race.com` with `email_verified == true`).
2. **No PII in Shared Documents**: `djProfiles` stores only `uid`, `displayName`, `defaultStageName`, `activePresetId`, `createdAt`, and `updatedAt` — zero emails, phone numbers, or addresses.
3. **Strict Lazy-Asset Safety**: `assetCatalog` stores compact metadata only (`fileSizeBytes <= 524288000`, `externalUrl` must be empty or `https://...` and `<= 500` chars). Base64 payloads are structurally impossible.
4. **Immutable Ownership & Timestamps**: `ownerId` and `createdAt` can never change on update; `createdAt == request.time` on create and `updatedAt == request.time` on every write.
5. **Terminal State Locking**: Once a `progressLogs` entry transitions to `status == 'archived'`, standard users cannot mutate it further.
6. **ID Poisoning Prevention**: Every single-document `get`, `create`, `update`, and `delete` checks `isValidId(docId)` (`^[a-zA-Z0-9_\-]+$`, `<= 128` chars).

## 2. The "Dirty Dozen" Attack Payloads (All Must Return PERMISSION_DENIED)

1. **Identity Spoofing on Preset Create**: `POST /stagePresets/p1` with `ownerId: "victim_uid"` while authenticated as `attacker_uid`.
2. **Ghost / Shadow Field Injection**: `POST /stagePresets/p1` adding an undeclared field `isAdmin: true` or `isVerified: true`.
3. **Unverified Email Write**: `POST /progressLogs/log1` with `request.auth.token.email_verified == false`.
4. **Admin Email Spoof Without Verification**: `GET /stagePresets/other_preset` with `email: "zhoumi@42race.com"` and `email_verified: false`.
5. **Cross-Tenant List Scraping**: `LIST /stagePresets` without `where('ownerId', '==', request.auth.uid)`.
6. **ID Poisoning**: `POST /stagePresets/../../../evil$id` or a 1,500-character document ID.
7. **Client Timestamp Forgery**: `POST /progressLogs/log1` sending a client-forged `createdAt` not equal to `request.time`.
8. **Immutable Field Hijack**: `PATCH /stagePresets/p1` attempting to mutate `ownerId` or `createdAt`.
9. **Terminal State Violation**: `PATCH /progressLogs/archived_1` attempting to edit `title` or `status` once `existing().status == 'archived'`.
10. **Value Poisoning on Allowed Update Field**: `PATCH /stagePresets/p1` setting `stageName` to a 5,000-character string or a boolean.
11. **Unsafe Asset URL Injection**: `POST /assetCatalog/a1` setting `externalUrl: "javascript:alert(1)"` or `data:application/octet-stream;base64,...`.
12. **Profile UID Mismatch**: `POST /djProfiles/userA` where `data.uid == "userB"`.
