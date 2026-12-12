# ADR capture-0006: S3-compatible object storage through boto3, one bucket per data class

**Status:** Accepted · **Date:** 2026-12-12 · **Deciders:** capture (Rares)

## Context
architecture.md §5 chooses S3-compatible storage with separate buckets per data class; §9 requires encryption at rest and signed, expiring URLs; ADR-0004 keeps C3 (`raw-captures`) readable only by the capture service. Until now only `LocalStorage` existed, which ties the service to one machine's disk.

## Decision
- `S3Storage` (`capture/s3storage.py`) implements the same `Storage` protocol as `LocalStorage`, with **boto3**.
- The logical buckets `raw-captures` (C3) and `identity-packages` (C2) map to two **different** real buckets (`CAPTURE_S3_BUCKET_RAW`, `CAPTURE_S3_BUCKET_PACKAGES`); configuring the same name for both is refused, so IAM can grant C3 to the capture role alone.
- Every write sets server-side encryption: SSE-S3 (AES256) by default, SSE-KMS when `CAPTURE_S3_KMS_KEY_ID` is set.
- URIs are `s3://<logical-bucket>/<key>`, with the same key validation as local storage; keys hold opaque ids and hashes only.
- Credentials come only from the standard AWS chain (environment, shared config, instance/task role). `CAPTURE_S3_ENDPOINT_URL` points at MinIO, R2 or another compatible endpoint.
- The protocol gains `open_local(uri)`: the uploaded clip is downloaded to a private (0700) temp directory for OpenCV and removed when analysis ends, even on failure.
- `presign_get(uri, expires_s)` issues download URLs of at most 15 minutes for later C2 delivery (I-6).
- `wipe()` is refused on S3, and `CAPTURE_STORAGE=s3` refuses to start without `CAPTURE_DATABASE_URL`: objects must never outlive the records that let the service purge or withdraw them.

## Options considered
- **boto3:** the reference SDK; works against AWS, MinIO and R2; typed through `boto3-stubs`; testable offline with moto. Synchronous, which matches the service.
- **aioboto3 / aiobotocore:** async, but the service is synchronous and the pipeline would need an async rewrite.
- **MinIO Python SDK:** smaller, but SSE-KMS, presigning and retries differ from AWS, and it ties the code to one vendor's client.
- **fsspec/s3fs:** a filesystem abstraction we do not need; harder to see exactly which headers (SSE) each write sends.

## Consequences
- Easier: the service can run on more than one machine; encryption and bucket separation are enforced in code and tests.
- Harder: an analysis now downloads the clip once to a temp file; a crash between upload and delete leaves the clip under the session prefix until the purge removes it.
- Not yet: bucket policies, lifecycle rules (a safety-net expiry on `raw-captures`) and access logging are infrastructure, outside this repository.
- Revisit when: uploads should go straight from the phone to the bucket through presigned PUTs instead of through the service.
