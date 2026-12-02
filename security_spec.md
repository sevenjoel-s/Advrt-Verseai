# Security Specification — Advrt Verse AI

## 1. Data Invariants
1. **User Identity Isolation**: A `users/{userId}` document can only be created or read by its owner (`request.auth.uid == userId`) or a verified admin. Self-assignment of `role: 'admin'` is strictly blocked.
2. **Project Ownership**: Every `projects/{projectId}` document requires `userId == request.auth.uid` on creation and immutable `userId` and `createdAt` on updates. List queries require `resource.data.userId == request.auth.uid || isAdmin()`.
3. **Brand Kit Isolation**: Every `brandKits/{kitId}` document is strictly scoped to `userId == request.auth.uid || isAdmin()`.
4. **Marketplace Template Integrity**: Public users can only read `templates` where `isPublished == true`. Only admins can create, update, or delete marketplace templates.
5. **Support Ticket Privacy**: Users can create and read their own `supportTickets` (`status` locked to `'open'` on create); only admins can update `status` or `adminNotes`.
6. **Temporal Integrity**: All `createdAt` and `updatedAt` timestamps must match `request.time` at write time.
7. **Terminal State Protection**: Completed or failed video jobs cannot transition backwards without admin intervention.

## 2. Dirty Dozen Adversarial Payloads (Expected: PERMISSION_DENIED)
1. **Unauthenticated read** on `/users/user123` -> Denied (`isSignedIn()` false).
2. **Cross-user PII read** on `/users/victimUid` by `attackerUid` -> Denied (`isOwner` false).
3. **Self-promotion** on `/users/attackerUid` create with `role: "admin"` -> Denied (`incoming().role == 'user'`).
4. **Shadow field injection** on `/users/attackerUid` update with `{ displayName: "X", isAdmin: true, updatedAt: serverTimestamp() }` -> Denied (`affectedKeys().hasOnly(...)`).
5. **Unverified email write** on `/projects/proj1` with `email_verified: false` -> Denied (`isVerified()` false).
6. **Oversized document ID poisoning** on `/projects/` + 500-char ID -> Denied (`isValidId()` false).
7. **Owner spoofing** on `/projects/proj1` create with `userId: "otherUser"` -> Denied (`incoming().userId == request.auth.uid`).
8. **Blanket list scraping** on `/projects` without `where('userId', '==', uid)` -> Denied (`resource.data.userId == request.auth.uid`).
9. **Immutable field tampering** on `/projects/proj1` update changing `userId` or `createdAt` -> Denied.
10. **Non-admin template creation** on `/templates/tmpl1` by regular user -> Denied (`isAdmin()` false).
11. **Non-admin support ticket status escalation** on `/supportTickets/t1` updating `status: "resolved"` -> Denied.
12. **Client-forged timestamp** on `/brandKits/k1` with `createdAt: Timestamp(2020-01-01)` -> Denied (`incoming().createdAt == request.time`).
