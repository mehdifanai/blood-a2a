# Contributing to `blood-a2a`

Thank you for your interest in contributing to `blood-a2a`.

## Development Prerequisites

- Blood toolchain `v0.0.28` (`blood --version`)
- Node.js `v22+` (for peer conformance & benchmark scripts and WASM verification)
- Python `3.10+` (for Python peer benchmark comparison)

## Local Verification Checklist

Before opening a pull request, run:

```bash
blood check
blood test
blood lint
blood bench
blood build --release --opt z --lto full --target wasm32-unknown-unknown --emit cdylib -o docs/blood_a2a.wasm blood_a2a_wasm.a2a_dispatch
blood build --release --opt 3 --lto full -o bench/a2a_server_blood examples/a2a_server.blood
node bench/bench_a2a.mjs
```

## Pull Request Guidelines

- Keep changes focused and add unit or `pkg/verify` property tests for every state-machine, schema-validation, or JSON-RPC framing change.
- Preserve compile-time capability isolation: read-only helpers must not add `PushNotifyCap` or `AgentTransport` to their `needs` row, and `docs/blood_a2a.wasm` must remain zero-import (`0` host imports).
- Never commit compiled native binaries (`.exe`, `.pdb`, `bench/a2a_server_blood`) or host-identifying machine details (CPU SKUs, OS build numbers, usernames, or local paths).
- Target `main` via pull request with passing CI checks.
