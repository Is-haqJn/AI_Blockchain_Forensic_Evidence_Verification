

# AI-Assisted Cross-Chain Evidence Verification and Chain-of-Custody

**Product Requirements Document (PRD)**
**Version:** 1.0
**Owner:** Is-haq Mohammed
**Date:** Today

## 1. Overview

**Problem**
Forensic teams need a fast and auditable way to verify digital evidence integrity. Single-chain records and plain hashing are not enough against manipulation and chain risks.

**Solution**
A verification service that fingerprints a file, runs AI integrity checks, records the hash and custody events on Chain A, and anchors compact proofs to Chain B. A Verifier API fuses AI scores with cross-chain proofs to return Accept, Flag, or Reject with reasons and an audit report.

**Goals**

* G1: Ship a working verifier MVP that anyone can run locally.
* G2: Quantify accuracy, latency, and cost on a small labeled set.
* G3: Produce defensible documentation for a master’s defense.

## 2. Scope

**In scope**

* Images first. Small video subset optional.
* Off-chain file storage. On-chain: hashes and minimal metadata only.
* Two EVM networks: local dual chain for experiments, optional public testnets for demo.

**Out of scope**

* Custom LLM training.
* Production-grade bridge. Use a trusted relayer in MVP.
* Personal data storage on chain.

## 3. Users and Personas

* Digital Forensic Analyst: uploads and verifies evidence, reads reports.
* Custodian: adds custody events when evidence changes hands.
* Auditor: reads proofs and reports, no write permissions.
* Admin: manages roles, policies, and anchor intervals.

## 4. User Stories with Acceptance Criteria

1. **Register evidence**

   * As a Collector, I upload an image and receive a tx hash from Chain A.
   * Accept when: duplicate SHA-256 is rejected with HTTP 409; new record returns `{sha256, txHashA}`.

2. **Add custody event**

   * As a Custodian, I append a custody event.
   * Accept when: event appears in chronological order and emits on-chain event id.

3. **Verify evidence**

   * As an Analyst, I submit a file or its SHA-256.
   * Accept when: API re-hashes, checks Chain A record, confirms anchor on Chain B, runs AI checks, and returns `{decision, reasons, ai, chainA, chainB, reportId}`.

4. **Export audit**

   * As an Auditor, I download a PDF that includes AI scores, custody trail, and both tx hashes.
   * Accept when: report renders in under 2 seconds and can be validated offline from the included data.

## 5. Non-Functional Requirements

* Privacy: no raw evidence on chain, limit metadata to non-PII.
* Performance: verify an image in under 3 seconds on a laptop.
* Reliability: anchor interval defaults to 300 s; failed anchors retry 3 times then alert.
* Security: RBAC, signed actions for critical operations, secrets never committed.
* Reproducibility: deterministic decision policy and pinned dependencies.

## 6. Architecture

**Services**

* Verifier Service (Python FastAPI): hashing, EXIF, pHash, AI inference, decision logic.
* Web Service (Node.js Express): auth, UI API, reporting, blockchain RPC, job queue.
* Relayer: builds Merkle root of Chain A evidence and posts to Chain B at fixed interval.

**Chains**

* Chain A: EvidenceRegistry for registrations and custody events.
* Chain B: AnchorRegistry for Merkle roots.

**Storage**

* Off-chain files in local or S3-compatible bucket.
* Postgres for app state and reports.

## 7. Data Models

**evidence.json**

```json
{
  "sha256": "0x...",
  "phash": "0x...",
  "meta": {"mime":"image/jpeg","size":123456,"exif": {"Make":"NIKON","Model":"D3500","CreateDate":"2024:10:02 14:05:03"}},
  "registeredAt": "2025-08-26T16:00:00Z"
}
```

**report.json**

```json
{
  "evidence":"sha256:0x...",
  "ai":{"exifIssues":["Missing GPS"],"phashDistance":12,"modelScore":0.71,"risk":0.58},
  "chainA":{"txHash":"0x...","block":12345},
  "chainB":{"anchorTx":"0x...","merklePath":["0xa","0xb"]},
  "decision":"Flag",
  "reasons":["Inconsistent EXIF","High model score"],
  "generatedAt":"2025-08-26T16:22:03Z"
}
```

## 8. Decision Policy

```
risk = 0.4 * modelScore + 0.35 * normalized_pHash + 0.25 * EXIF_anomaly
Accept if risk < 0.30
Flag if 0.30 <= risk <= 0.60
Reject if risk > 0.60
```

* Persist thresholds in config and include them in each report.

## 9. Smart Contracts

**Chain A: EvidenceRegistry**

* `registerEvidence(bytes32 sha256Hash, string metaCID)`
* `addCustodyEvent(bytes32 sha256Hash, string eventType, string notes)`

**Events**

* `EvidenceRegistered(bytes32 sha256Hash, address submitter, uint64 createdAt)`
* `CustodyAdded(bytes32 sha256Hash, address actor, string eventType, uint64 timestamp)`

**Chain B: AnchorRegistry**

* `anchorRoot(bytes32 merkleRoot, uint64 fromBlock, uint64 toBlock)`
* `event RootAnchored(bytes32 merkleRoot, uint64 fromBlock, uint64 toBlock, uint64 anchoredAt)`

## 10. Cross-Chain Parameters

* Anchor interval: 300 s.
* Chain A confirmations before inclusion: 5 blocks.
* Merkle leaf: `keccak256(sha256Hash || txHashA || blockNumberA)`.
* Proof package in report: `[leaf, path[], root, txHashA, txHashB]`.
* Failure policy: 3 retries then alert and quarantine.

## 11. API Endpoints

```
POST /auth/login
POST /evidence/register   multipart form: file
  -> { sha256, txHashA }

POST /evidence/{sha256}/custody
  body: { eventType, notes }
  -> { txHashA }

GET  /evidence/{sha256}
  -> { metadata, custodyTrail }

POST /verify   multipart form: file OR { sha256 }
  -> {
       sha256,
       ai: { exif, phash, modelScore, risk },
       chainA: { txHash, block },
       chainB: { anchorTx, merklePath },
       decision, reasons, reportId
     }

GET  /reports/{reportId}.pdf
GET  /metrics
GET  /anchor/status
```

## 12. Security, Privacy, and Compliance

* RBAC roles: Collector, Custodian, Analyst, Auditor, Admin.
* All critical mutations require signed JWT and wallet signature.
* No PII on chain. Remove GPS by default from stored EXIF unless user opts in.
* Threat model:

  * Evidence manipulation, metadata spoofing, replay of custody events, single-chain rollback, relayer failure.
  * Mitigations: AI checks, unique hash constraint, two-chain anchor, integrity logs, operator alerts.
* Handling aligns with ISO/IEC 27037 principles. Note optional integration with C2PA and W3C Verifiable Credentials later.

## 13. Telemetry and KPIs

* AI: Accuracy, Precision, Recall, F1, ROC-AUC.
* Blockchain: tx confirmation time, anchor latency, gas per record, proof size.
* Product: p95 verify time, duplicate attempt rate, false positive rate.
* Dashboards: Grafana with Prometheus exporters.

## 14. Dev, Build, and Quality Gates

* Repo layout

contracts/          # Solidity
scripts/            # deployment, relayer
backend/fastapi/    # verifier service
backend/web/        # node express
infra/              # docker compose, Grafana, Postgres
tests/              # unit and integration tests


* CI: GitHub Actions with these steps

  * Lint and type check
  * Unit tests
  * Security scans: Slither for Solidity, Bandit for Python, npm audit and Snyk for Node
  * Build docker images
* Pre-commit hooks: secrets scan, formatting, license headers.

## 15. Milestones

* Week 1: Verifier service + Chain A contract + small dataset ready.
* Week 2: Relayer and Chain B anchor + decision thresholds calibrated.
* Week 3: Evaluation runs, ablation, PDF reports, slide deck.

## 16. Risks and Mitigations

* Testnet instability: keep full local dual-chain for evaluation.
* AI dataset bias: use at least two small datasets and document limits.
* Gas variability: report local costs and provide testnet estimates separately.

## 17. Glossary

* EvidenceRegistry: contract storing evidence hash and custody events on Chain A.
* AnchorRegistry: contract storing Merkle roots on Chain B.
* Anchor: posting a compact proof from Chain A to Chain B.

---

