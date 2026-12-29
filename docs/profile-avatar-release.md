# Profile avatars: migration 007 release checks

The avatar bucket is intentionally public because profile/discovery photos appear to non-signed-in visitors. Someone who knows a valid object URL can fetch its bytes. A random filename is **not** an authorization mechanism. The UI must explain this before accepting an image, and offer removal. Do not upload private documents or someone else's photo without their consent.

- Apply 007_profile_avatar.sql only after preceding migrations; existing profile rows default to null. If an avatars bucket already exists, the migration intentionally fails instead of making old/private files public. An operator must inspect the bucket and decide on a separately approved migration or alternative bucket.
- The bucket accepts image/webp and at most 524,288 bytes (512 KiB). The client should decode/re-encode image pixels to WebP, remove metadata, limit dimensions and size, and reject non-image/malformed input. Bucket restrictions are enforced by Storage's upload implementation, not by plain PostgreSQL. The client is not a security boundary: test actual MIME/size enforcement in a separate Storage environment, and consider server-side image decoding/moderation before a public launch if untrusted byte uploads are a concern. The 512 KiB limit is per object, not a per-user aggregate quota.
- Persist only a null or a canonical object key under the owner's UUID folder, with an immutable random UUIDv4 WebP filename. Profile RLS and column grants permit own updates; the path check rejects another user's folder, arbitrary URLs, noncanonical IDs and other extensions. The check guarantees shape and ownership namespace, not that bytes exist at that key.
- The Storage API attaches the authenticated creator's owner_id to metadata. Owner-only SELECT/INSERT/DELETE are required for listing, upload and cleanup. There is no UPDATE/upsert permission, and scoped restrictive policies protect the avatar bucket even when broader permissive policies already exist. Public exact-path content serving is intentionally distinct from metadata enumeration. Use fixed configured Storage origin/bucket and validated keys, not arbitrary image URLs, service_role keys, or user metadata roles.
- Upload a new object, then save the profile reference. Delete only an obsolete owned object after the profile reference has been switched or cleared. RLS also blocks deleting an object still referenced at the current database statement snapshot. Handle ambiguous write failures, concurrent sessions, and cleanup errors explicitly; a saved reference and object bytes are different operations, not one transaction. Never delete object metadata directly via SQL; use the Storage API. If deletion fails, the prior image may still be accessible to a person with its URL. Browser/CDN copies may survive temporarily; do not promise immediate erasure everywhere.
- Account removal needs authorized Storage object cleanup before deleting its Auth user. Add operational orphan review/cleanup with per-user retention and storage limits; don't silently delete existing data.

## Local and staging verification

The disposable PostgreSQL/PGlite storage fixture only mimics metadata columns, grants and RLS. It cannot verify real Storage object serving, MIME detection, S3 consistency, CDN cache, project JWT issuance, or file bytes.

Before main/production rollout, use a separate actual Supabase test project and synthetic images to confirm:

1. New anonymous user sees profile avatar URL when published (exact public GET), but cannot list avatar objects or upload/delete.
2. Account A can create an own unique WebP <=512KiB; bad MIME / >512KiB upload refused; same key upsert rejected. Invalid/external key and account B's prefix rejected; profile A cannot point into B's folder.
3. Account B cannot list A's object metadata or delete/overwrite/rename A's image, even with broader existing policies; cannot modify A's profile. User A can replace or clear and remove only old owned object. No arbitrary external URLs or credential values.
4. Failure recovery: upload fails, profile update fails or is ambiguous, account changes, concurrent updates, old deletion fails, reload, avatar fallback for missing files. Verify old bytes not destroyed before confirmed reference change.
5. Inspect bucket limits, public file behavior, Storage Security Advisor, retention/orphan counts, moderation and applicable privacy disclosure. Do not upload real user photos during QA or alter production solely to test.

Official references:
- [Storage access control](https://supabase.com/docs/guides/storage/security/access-control)
- [Storage ownership](https://supabase.com/docs/guides/storage/security/ownership)
- [Public and private buckets](https://supabase.com/docs/guides/storage/buckets/fundamentals)
- [Storage upload limits](https://supabase.com/docs/guides/storage/uploads/file-limits)
- [Storage permissions](https://supabase.com/docs/guides/storage/security/permissions)
- [Delete objects using the API](https://supabase.com/docs/guides/storage/management/delete-objects)
- [User management and Storage ownership](https://supabase.com/docs/guides/auth/managing-user-data)
