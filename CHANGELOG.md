# Changelog

All notable changes to `blood-a2a` are documented in this file.

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [0.9.1] - 2026-12-31

### Changed
- **Source-only repository hygiene:** Removed committed `docs/blood_a2a.wasm` from git and added `.blood-db/` and `*.wasm` to `.gitignore`.
- **Fresh zero-import WASM in GitHub Pages & CI:** Updated `.github/workflows/pages.yml` to install Blood `v0.0.28`, compile `_site/blood_a2a.wasm` fresh (`--release --opt z --lto full`), and verify `0` imports and required exports before deploying. Scoped WASM verification and `bench/bench_a2a.mjs "$RUNNER_TEMP/blood_a2a.wasm"` in `.github/workflows/ci.yml` to Linux, and allowed `bench/bench_a2a.mjs` to accept a custom WASM path argument.
- **Release & docs polish:** Switched `.github/workflows/release.yml` to `blood test --release`, added CI/scan/release badges to `README.md`, and updated the upstream A2A link to `https://github.com/a2aproject/A2A`.

## [0.9.0] - 2026-12-31

### Added
- **Agent Card (`/.well-known/agent.json`) schema and strict validator** (`validate_agent_card`, `validate_agent_card_json`, `encode_agent_card_json`, `encode_validation_report_json`) aligned with A2A `v0.1.0` (optional `description`, `authentication`, and `defaultInputModes`/`defaultOutputModes` accepting both `"text"`/`"file"`/`"data"` and MIME types) using a single-pass zero-allocation `std.json.Cursor.next_field` scanner with trailing-garbage rejection and exact path-level error diagnostics.
- **Typed A2A Task State Machine** (`TaskState`: `Submitted`, `Working`, `InputRequired`, `Completed`, `Failed`, `Canceled`) with `is_terminal_state`, `is_valid_transition`, and `transition_task` recording timestamped transition reasons and enforcing terminal-state absorption.
- **A2A v0.1.0 JSON-RPC 2.0 Wire Engine** (`handle_a2a_frame`, `dispatch_a2a_ndjson`) implementing `agent/card` (dynamically reflecting active `pushNotifications` and `streaming` capabilities), `tasks/send`, `tasks/get` (`historyLength`), `tasks/cancel`, `tasks/pushNotification/set`, `tasks/pushNotification/get`, `tasks/sendSubscribe` (SSE `status` and `artifact` frames), and `tasks/resubscribe` (`-32004`). Rejects trailing non-whitespace JSON bytes with `-32700` and invalid Request ID types with `-32600`.
- **Typed Wire Primitives**: `RequestId` (`U64`, `I64`, `Str`, `Null`), ordered `Part` union (`Text`, `File`, `Data`), `Message` (`User` / `Agent`), `ArtifactBuilder` (`FilePartSpec`, `ChunkFlags`), `SandboxCaps`, and A2A error codes `-32001` through `-32005`.
- **Compile-Time Algebraic-Effect Capability Boundaries**: `service TaskStoreCap`, `service PushNotifyCap`, and `service AgentTransport`, with stateful `InMemoryTaskStoreCap`, fail-closed `DeniedPushNotifyCap` (`-32003`), `MockPushNotifyCap`, `StdioAgentTransport`, and read-only helper `inspect_task_readonly` (`needs { TaskStoreCap }`).
- **Verification & Randomized Property Checks**: 32 tests in `lib_tests.blood` (`blood test --release`), including 3 randomized `pkg/verify` property checks covering terminal-state absorption, Agent Card validation soundness, and JSON-RPC Request ID / escaped-string round-trips.
- **Native Stdio CLI & Zero-Import WASM**: `examples/a2a_server.blood` (`--allow-push` opt-in) and `wasm_bridge.blood` exporting `a2a_dispatch` and `a2a_validate_card` with `0` host imports (`docs/blood_a2a.wasm`).
- **Benchmarks & Interactive Playground**: Fair Node.js (`bench/peer_node.mjs`) and Python (`bench/peer_py.py`) benchmark harness (`bench/bench_a2a.mjs`), native `blood bench` benchmarks, SVG chart (`docs/assets/benchmarks.svg`), and live GitHub Pages WASM workbench (`docs/`).
- **CI, Security Scan, Pages, and Release Workflows**: SHA-pinned GitHub Actions for cross-platform Blood v0.0.28 CI, Blood security scanning, Pages deployment, and tagged binary + WASM releases.
