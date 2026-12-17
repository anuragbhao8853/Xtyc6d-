# Security Specification & Payload-First TDD — ANURAG CHAT

## 1. Data Invariants
1. **Identity Isolation (PII Split)**: `usersPrivate/{uid}` stores `email`, `phone`, `whatsappNumber`, and `blockedUids`. Only the owning authenticated user (`request.auth.uid == userId`) can read or write it. `usersPublic/{uid}` contains zero PII.
2. **Membership Gate**: `chats/{chatId}/messages/{messageId}` and `chats/{chatId}/members/{memberId}` cannot be read or written unless the caller's `request.auth.uid` is currently listed in the parent `chats/{chatId}.memberIds` (enforced via `get()`).
3. **Immutable Ownership & Temporal Integrity**: `createdBy`, `senderId`, `callerId`, `reporterId`, `authorId`, and `createdAt` cannot be forged or mutated after creation. Timestamps must equal `request.time`.
4. **Terminal State Locking on Calls**: Once a `CallRecord` reaches `'ended'`, `'missed'`, or `'declined'`, no further updates are permitted.
5. **Group Admin Enforcement**: Only chat `adminIds` can change group `name`, `description`, `avatarUrl`, `memberIds`, or `adminIds`. Non-admin members may only update `lastMessageText`, `lastMessageType`, `lastMessageSenderId`, `lastMessageAt`, and `updatedAt` when sending a message.
6. **Bounded Arrays & Strict String Lengths**: All arrays (`memberIds <= 50`, `adminIds <= 20`, `starredBy <= 50`, `readBy <= 50`, `deliveredTo <= 50`, `blockedUids <= 100`) and all strings have explicit `.size()` bounds.

## 2. The "Dirty Dozen" Adversarial Payloads
1. **PII Blanket Read**: Non-owner attempts `GET /usersPrivate/victimUid` -> `PERMISSION_DENIED`.
2. **Shadow Field Injection on Profile**: Owner creates `/usersPublic/uid` with `isAdmin: true` ghost key -> `PERMISSION_DENIED`.
3. **Sender Spoofing**: Authenticated member attempts `CREATE /chats/{chatId}/messages/{msgId}` with `senderId: "otherUser"` -> `PERMISSION_DENIED`.
4. **Non-Member Message Read**: Authenticated non-member attempts `LIST /chats/{chatId}/messages` -> `PERMISSION_DENIED`.
5. **Client Timestamp Forgery**: Member creates message with client-supplied past `createdAt` instead of `request.time` -> `PERMISSION_DENIED`.
6. **Non-Admin Group Hijack**: Regular group member attempts to add themselves to `adminIds` -> `PERMISSION_DENIED`.
7. **Post-Terminal Call Mutation**: Participant tries to update a call whose status is already `'ended'` -> `PERMISSION_DENIED`.
8. **Message Edit by Non-Sender**: Another chat member attempts to edit `text` of a message they did not send -> `PERMISSION_DENIED`.
9. **ID Poisoning**: User attempts to write document with 500-character ID or invalid characters (`../evil`) -> `PERMISSION_DENIED`.
10. **Unverified Email Write**: User with `email_verified == false` attempts to create a chat -> `PERMISSION_DENIED`.
11. **Oversized Payload (Denial of Wallet)**: User submits a 50,000-character message `text` exceeding 4,000 limit -> `PERMISSION_DENIED`.
12. **Blanket Query Scraping**: User attempts `LIST /calls` without filtering to `participantIds` containing their UID -> `PERMISSION_DENIED`.
