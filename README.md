<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/assets/logo-dark.svg">
    <source media="(prefers-color-scheme: light)" srcset="docs/assets/logo-light.svg">
    <img alt="blood-a2a — Agent2Agent Protocol SDK in Blood" src="docs/assets/logo-dark.svg" width="420">
  </picture>
</p>

<p align="center">
  <strong>Pure-Blood v0.0.28 Agent2Agent (A2A v0.1.0) Protocol SDK, Agent Card Validator &amp; Compile-Time Capability Sandbox.</strong><br>
  Native NDJSON stdio server + zero-import WebAssembly runtime.
</p>

<p align="center">
  <a href="https://mehdifanai.github.io/blood-a2a/">Live WASM Playground</a> ·
  <a href="docs/ARCHITECTURE.md">Architecture</a> ·
  <a href="bench/README.md">Benchmarks</a> ·
  <a href="CHANGELOG.md">Changelog</a> ·
  <a href="https://github.com/mehdifanai/blood-a2a/releases">Releases</a>
</p>

<p align="center">
  <a href="https://github.com/mehdifanai/blood-a2a/releases"><img src="https://img.shields.io/badge/Release-v0.9.1-dc1f3a" alt="Release v0.9.1" /></a>
  <a href="https://blood-lang.org"><img src="https://img.shields.io/badge/Blood-0.0.28-dc1f3a" alt="Blood 0.0.28" /></a>
  <a href="https://github.com/mehdifanai/blood-a2a/actions"><img src="https://github.com/mehdifanai/blood-a2a/actions/workflows/ci.yml/badge.svg?branch=main" alt="CI" /></a>
  <a href="https://github.com/mehdifanai/blood-a2a/actions/workflows/blood-scan.yml"><img src="https://github.com/mehdifanai/blood-a2a/actions/workflows/blood-scan.yml/badge.svg?branch=main" alt="Blood Scan" /></a>
  <a href="https://mehdifanai.github.io/blood-a2a/"><img src="https://img.shields.io/badge/WASM-0_host_imports-141312?labelColor=dc1f3a" alt="Zero-import WASM" /></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-141312" alt="MIT License" /></a>
</p>

---

## Why `blood-a2a`

Multi-agent systems exchanging [Agent2Agent (A2A)](https://github.com/a2aproject/A2A) JSON-RPC 2.0 frames face three recurring failure modes: malformed `/.well-known/agent.json` capability cards discovered at runtime, illegal task state resurrection after terminal states (`completed`, `failed`, `canceled`), and ambient authority over outbound push notification webhooks.

`blood-a2a` implements the A2A v0.1.0 protocol surface directly in [Blood `v0.0.28`](https://blood-lang.org) with zero external runtime dependencies:

- **Strict Agent Card Validator (`validate_agent_card`, `validate_agent_card_json`)**: Single-pass `std.json.Cursor` parser + semantic validator checking required A2A v0.1.0 fields (`name`, `http`/`https` `url`, `version`, boolean `capabilities`, non-empty unique-ID `skills[]`) while properly supporting optional v0.1.0 fields (`description`, `defaultInputModes`/`defaultOutputModes` accepting both `"text"`/`"file"`/`"data"` and MIME types, `authentication`), rejecting trailing garbage, and returning a structured `CardValidationReport` with exact JSON paths.
- **Typed Task State Machine (`TaskState`, `is_valid_transition`, `transition_task`)**: Models `Submitted`, `Working`, `InputRequired`, `Completed`, `Failed`, and `Canceled` with timestamped transition history. Terminal states are strictly absorbing (checked across 300 randomized state-transition sequences via `pkg/verify`).
- **A2A JSON-RPC 2.0 Wire Engine**: Handles `agent/card` (dynamically reflecting active `pushNotifications` and `streaming` capability layers), `tasks/send`, `tasks/get` (with `historyLength`), `tasks/cancel`, `tasks/pushNotification/set`, `tasks/pushNotification/get`, and `tasks/sendSubscribe` (SSE framing). Supports `u64`, signed `i64`, and `str` Request IDs (returning `-32600` on invalid ID types and `-32700` on trailing garbage), ordered `Part` unions (`Text`, `File`, `Data`), `ArtifactBuilder`, and A2A error codes `-32001` through `-32005` alongside standard JSON-RPC `-32700` to `-32603`.
- **Compile-Time Algebraic-Effect Boundaries**: Separates `service TaskStoreCap`, `service PushNotifyCap`, and `service AgentTransport`. Ships with stateful `InMemoryTaskStoreCap`, fail-closed `DeniedPushNotifyCap` (`-32003`), and `MockPushNotifyCap`, plus `inspect_task_readonly` (`needs { TaskStoreCap }`) which statically cannot invoke `PushNotifyCap`.
- **Zero-Import WebAssembly (`blood_a2a.wasm`)**: Built fresh in CI/Pages and published on [GitHub Releases](https://github.com/mehdifanai/blood-a2a/releases) (`--opt z --lto full`, `202,990 B` raw / `85,353 B` gzip / `70,810 B` Brotli in `v0.9.0`) with **`0` host imports**, exporting `a2a_dispatch` and `a2a_validate_card`.

## Quick Start

### Check, test, lint, and benchmark

```bash
blood check
blood test --release  # 32 tests (including 3 randomized pkg/verify property checks)
blood lint            # 0 findings
blood bench           # native -O3 microbenchmarks
```

### Build and run the native stdio NDJSON server

```bash
blood build --release --opt 3 --lto full -o a2a_server examples/a2a_server.blood

# Fail-closed default (DeniedPushNotifyCap -> -32003 on pushNotification/*):
printf '{"jsonrpc":"2.0","id":1,"method":"agent/card"}\n' | ./a2a_server

# Enable MockPushNotifyCap explicitly:
printf '{"jsonrpc":"2.0","id":1,"method":"tasks/send","params":{"id":"t1","metadata":{"targetState":"working"},"message":{"role":"user","parts":[{"type":"text","text":"hello"}]}}}\n{"jsonrpc":"2.0","id":2,"method":"tasks/pushNotification/set","params":{"id":"t1","pushNotificationConfig":{"url":"https://hooks.example.org/cb"}}}\n' | ./a2a_server --allow-push
```

### Build the zero-import WebAssembly module

Prebuilt `blood_a2a.wasm` is attached to each [GitHub Release](https://github.com/mehdifanai/blood-a2a/releases) and built fresh during GitHub Pages deployment, or compile it locally:

```bash
blood build --release --opt z --lto full \
  --target wasm32-unknown-unknown --emit cdylib \
  -o blood_a2a.wasm blood_a2a_wasm.a2a_dispatch
```

## Fair Peer Benchmarks

Measured on `Windows x64` (`Blood v0.0.28`, `Node v24.24.0`, `Python 3.15.3`) across fair Node.js (`bench/peer_node.mjs`) and Python (`bench/peer_py.py`) peers passing identical protocol conformance checks. Full details and raw JSON live in [bench/README.md](bench/README.md).

<p align="center">
  <img src="docs/assets/benchmarks.svg" alt="blood-a2a v0.9.0 peer benchmark chart" width="860">
</p>

| Workload | Blood Native (`-O3`) | Blood WASM (`0` imports) | Node.js v24 | Python 3.15 |
|---|---:|---:|---:|---:|
| `tasks/send` direct dispatch (median/op) | **1.58 µs** | 5.36 µs | 2.22 µs | 8.80 µs |
| Agent Card strict validation (median/op) | 2.85 µs | 5.00 µs | **2.28 µs** | 9.98 µs |
| 500-frame stdio NDJSON pipeline (incl. startup) | **6.65 ms** (75.2k f/s) | — | 36.82 ms (13.6k f/s) | 44.82 ms (11.2k f/s) |

## Verification Summary

- **32 automated tests** (`blood test --release`, 0 failed, 0 skipped), including **3 randomized `pkg/verify` property checks**:
  1. **Terminal-state absorption** (300 trials): randomized state sequences never transition out of `Completed`, `Failed`, or `Canceled`.
  2. **Agent Card soundness** (250 trials): empty/whitespace names, duplicate skill IDs, and non-HTTP(S) URL schemes are always rejected with exact paths.
  3. **JSON-RPC lossless round-trip** (300 trials): arbitrary signed `i64` / string Request IDs and escaped JSON payloads round-trip cleanly.
- **`0` lint findings** (`blood lint`).
- **Live browser WASM verification**: interactive [playground](https://mehdifanai.github.io/blood-a2a/) executes `a2a_dispatch` and `a2a_validate_card` directly in WebAssembly with `0` console/page errors and `0` layout overflows across desktop and mobile Dark/Light modes.

## Limitations & Pre-1.0 Scope

- Built against Blood `v0.0.28` (pre-alpha toolchain); production deployments should place HTTP/TLS termination and OAuth/JWT verification in front of the stdio/WASM runtime.
- `InMemoryTaskStoreCap` and `MockPushNotifyCap` hold state in memory per process/call; durable storage or live HTTP webhook delivery should be provided as external host layers implementing `TaskStoreCap` and `PushNotifyCap`.

## License

MIT © 2026 Mehdi Fanai. See [LICENSE](LICENSE).
