# TestCode migration export container v1

The old site's user-initiated metadata-only library export produces `testcode-migration-v1.tcmigrate`. The outer container is encrypted in-browser using a separate export passphrase; there is no plaintext sidecar or import key in the header. Do not commit or share real exports or passphrases.

## Security / scope

- Requires the signed-in owner's already-unlocked vault and currently permitted protected-data access. No independent unlock path is added.
- Reads only the exact current vault row and current owner-RLS records. It refuses pending local changes, pending deletion journals, legacy/unverifiable revisions, mismatched local/cloud baseline, changed revisions, lost auth/lock, or oversized archive.
- The page issues only GETs for owner-scoped vault and active application rows; it makes no image storage or image metadata requests. It never calls sync or storage upload/delete. Opaque encrypted chunks are fetched then decrypted in memory with the already-active key and embedded inside the separately passphrase-encrypted archive.
- Image records and inline image data URLs are omitted. Media URLs and image metadata remain references, not crawled. Imported local images cannot be restored from this file alone. For retained URLs, credential-bearing query parameters and URL user-info are stripped. Session/auth credentials, active keys, key wraps, recovery/passphrases are excluded. Current tombstones and revision history/audit rows are excluded. The legacy SQL-only `testcode_statute_vaults` table is not read: no live consumer or safe current decryption path exists in the old app code; the active statute data in the main vault payload is included. A future importer must explicitly map the documented payload; this export does not itself implement import to the successor app.

## Binary outer container

All integers are unsigned big-endian.

Header (37 bytes):

| Offset | Bytes | Meaning |
|---|---:|---|
| 0 | 8 | ASCII `TCMIGR01` |
| 8 | 1 | format version `1` |
| 9 | 1 | KDF id `1` = PBKDF2-HMAC-SHA-256 |
| 10 | 1 | cipher id `1` = AES-256-GCM |
| 11 | 1 | salt length `16` |
| 12 | 1 | IV length `12` |
| 13 | 4 | PBKDF2 iterations (currently 600000; validate 100000–2000000) |
| 17 | 4 | plaintext block size (currently 1048576; validate 1–4194304) |
| 21 | 16 | random KDF salt |

Derive a 256-bit AES-GCM key from the UTF-8 export passphrase using PBKDF2-HMAC-SHA-256 and the header salt/iteration value. A container record is `index:u32 || plaintextLength:u32 || iv:12 || ciphertext`, where AES-GCM appends its 16-byte tag. For data records, `plaintextLength` is 1..block size. For the terminal record it is 0 and decrypted data is 12 bytes: data-record-count:u32 then total-inner-plaintext-bytes:u64. Record AAD is the full 37-byte header, record's first eight bytes, then one byte: `01` for data or `ff` for terminal. Indices begin at zero and are contiguous. A valid terminal record is mandatory and must authenticate the count and total; EOF before it is incomplete. The outer archive is capped at 256 MiB.

## Decrypted inner stream

1. ASCII magic `TCBNDL01` (8 bytes).
2. `manifestLength:u32`, then that many UTF-8 JSON bytes.
3. For each `manifest.assets` element in order, whose `index` is its zero-based array index:
   - `index:u32 || ffffffff:u32` begins the asset;
   - zero or more `index:u32 || chunkLength:u32 || chunkBytes` records, each 1..1 MiB;
   - `index:u32 || 00000000:u32` ends that asset.
4. `ffffffff:u32` ends the inner stream.

Manifest fields: `format: "testcode-migration-bundle"`, `version:1`, `exportedAt`, `sourceSnapshot:{revision,updatedAt}`, `payload` (the current vault JSON with unknown application fields preserved, apart from identified auth/secret material), `applicationData:{encryptedChunks:[{chunkId,revision,updatedAt,payload}]}` (active, owner-readable decrypted chunk records), `assets` (metadata keyed to binary order), and `security` (cipher/redaction count/external-reference note). Current exports have `assets: []` and `security.imageFilesOmitted: true`. Older v1 files may contain asset entries with `kind` equal to `local-manga` or `vault-asset`; the wire format and legacy reader compatibility are unchanged. Separate chunk rows are capped at 5000 records and 16 MiB of decrypted JSON (1 MiB encrypted JSON per row); metadata is capped at 32 MiB and the total archive at 256 MiB.

A compatible reader must reject unsupported version/algorithms, malformed lengths, repeated/skipped indices, invalid/truncated terminal marker, invalid tag, over-limit lengths, missing or duplicate asset ends, and mismatched count/byte totals before accepting data. It must never guess a passphrase or apply the archive to cloud storage automatically.
