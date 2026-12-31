# Security Policy

## Pre-1.0 Scope

`blood-a2a` is a pre-1.0 Agent2Agent (A2A) protocol SDK built on Blood `v0.0.28`. Consistent with [Blood's own security guidance](https://blood-lang.org), run untrusted remote A2A traffic behind an authenticated TLS reverse proxy and enforce least-privilege effect layers (defaulting to `DeniedPushNotifyCap` unless outbound push notifications are explicitly required).

## Reporting a Vulnerability

If you discover a parser denial-of-service, state-machine invariant bypass, memory-safety bug in the WASM C-ABI boundary (`wasm_bridge.blood`), or Agent Card validation flaw:

1. Please open a [GitHub Security Advisory](https://github.com/mehdifanai/blood-a2a/security/advisories/new) on this repository rather than posting an exploit publicly.
2. Include the minimal NDJSON or Agent Card JSON payload, `blood --version`, and target (`native` or `wasm32-unknown-unknown`).
3. Reports are triaged within 48 hours and addressed with a minimal fix and regression test (including a `pkg/verify` property test where applicable).
