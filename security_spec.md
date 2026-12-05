# DocuFlow Security Specification

## 1. Data Invariants
1. User profiles (`/users/{userId}`) contain PII (`email`) and are strictly readable and writable only by the matching authenticated user (`request.auth.uid == userId`).
2. Folders (`/folders/{folderId}`) belong strictly to a single `ownerId` matching `request.auth.uid`.
3. Documents (`/documents/{docId}`) belong to an immutable `ownerId`. Only the owner can list their documents, move them to folders, star/trash them, or delete them.
4. Collaborators (`/documents/{docId}/members/{memberUid}`) can only be added by the document owner, via a matching pending email invite (`/invites/{inviteId}`), or via an active share link (`/shareLinks/{token}`).
5. Versions (`/documents/{docId}/versions/{versionId}`) inherit access from the parent document via Master Gate `get()` / `exists()` checks. Viewers may read versions; only Owners and Editors may create or annotate versions; only Owners may delete versions.
6. Messages (`/documents/{docId}/messages/{messageId}`) inherit access from the parent document; only Owners and Members may read or append messages, and `authorId` must equal `request.auth.uid`.
7. Invites (`/invites/{inviteId}`) are readable only by the document `ownerId` or the verified recipient (`request.auth.token.email == resource.data.targetEmail && request.auth.token.email_verified == true`). Accepting an invite atomically requires `documents/{docId}/members/{uid}` to exist via `existsAfter()`.
8. Share links (`/shareLinks/{token}`) cannot be listed by non-owners; single-token `get` requires knowledge of the exact token ID and that `active == true` (unless owner).

## 2. The "Dirty Dozen" Payloads (Adversarial Checks)
1. **Unverified Email Write**: Creating a folder or document when `request.auth.token.email_verified == false` -> `PERMISSION_DENIED`.
2. **Identity Spoofing on Create**: Creating `/documents/doc1` with `ownerId: "victim_uid"` while signed in as `attacker_uid` -> `PERMISSION_DENIED`.
3. **Shadow Field Injection**: Creating `/documents/doc1` with an extra field `isAdmin: true` -> `PERMISSION_DENIED` (`keys().hasOnly(...)`).
4. **ID Poisoning**: Creating `/documents/invalid$id!withSpaces` -> `PERMISSION_DENIED` (`isValidId`).
5. **Privilege Escalation via Member Self-Write**: Attacker writes `/documents/doc1/members/attacker_uid` with `role: "editor"` and `shareToken: null, inviteId: null` -> `PERMISSION_DENIED`.
6. **Stale / Revoked Share Token Claim**: Attacker writes `/documents/doc1/members/attacker_uid` referencing an inactive (`active: false`) `shareLinks` token -> `PERMISSION_DENIED`.
7. **Viewer Mutation Attempt**: A user with `role: "viewer"` in `members` attempts to update `documents/doc1` (`title` or `currentVersionNumber`) -> `PERMISSION_DENIED`.
8. **Immortal Field Tampering**: Editor updates `documents/doc1` trying to change `ownerId` or `createdAt` -> `PERMISSION_DENIED`.
9. **Client Timestamp Forgery**: Creating a document with `createdAt` not equal to `request.time` -> `PERMISSION_DENIED`.
10. **PII Cross-User Read**: Signed-in User B reads `/users/userA` or lists `/documents/doc1/members` when not the owner -> `PERMISSION_DENIED`.
11. **Query Scraping**: User B runs `getDocs(collection(db, 'documents'))` without `where('ownerId', '==', userB.uid)` -> `PERMISSION_DENIED`.
12. **Type/Size Poisoning**: Creating a document with `title` > 200 chars or `sizeBytes` negative -> `PERMISSION_DENIED`.
