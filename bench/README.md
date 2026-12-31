# `blood-a2a` v0.9.0 Benchmarks

Fair, reproducible peer benchmarks comparing `blood-a2a` (native Blood `-O3` and zero-import WASM `--opt z`) against idiomatic Node.js (`bench/peer_node.mjs`) and Python 3 (`bench/peer_py.py`) A2A implementations.

## Methodology & Fairness Controls

1. **Identical conformance gate first**: Before any timing loop begins, `bench/bench_a2a.mjs` runs identical A2A `tasks/send`, `tasks/pushNotification/set` (`-32003` fail-closed + allowed), `tasks/cancel` (`-32002` terminal rejection), and Agent Card validation checks across all four targets (`blood-a2a` native, `blood_a2a.wasm`, Node.js peer, Python 3 peer).
2. **Same protocol semantics**: Every peer implements the same A2A task state machine, transition validation, artifact generation, content-type checking, and Agent Card schema rules.
3. **Warmup + multi-round medians**:
   - **Direct in-process workloads**: 200 warmup iterations followed by 5 timed rounds of 2,000 iterations each (median ns/op reported). Native Blood direct numbers are collected via `blood bench` (`-O3`).
   - **Stdio NDJSON end-to-end pipeline**: 1 warmup run followed by 5 timed rounds piping 500 frames (250 `tasks/send` + 250 `tasks/get`) through stdin/stdout and asserting all 500 response frames. Includes full process cold start.
4. **Honest scope disclosure**:
   - `blood_a2a.wasm` direct timings include JavaScript `TextEncoder`/`TextDecoder` conversion, `blood_alloc`/`blood_free`, and linear-memory copy across the JS/WASM boundary on every single call.
   - Node.js V8 uses its C++ `JSON.parse` fast path for in-process card validation, where it edges out native Blood (`2.28 µs` vs `2.85 µs`), while Blood native leads direct `tasks/send` dispatch (`1.58 µs` vs `2.22 µs`) and end-to-end 500-frame stdio throughput (`6.65 ms` vs `36.82 ms` — **5.5x faster** including startup).

## Measured Results (`Windows x64`)

Environment: `Windows x64` · `Blood v0.0.28` · `Node v24.24.0` · `Python 3.15.3` (raw JSON recorded in `bench/results/latest.json`).

### A. Direct In-Process Latency (median per operation, lower is faster)

| Target | `tasks/send` Dispatch | Agent Card Validation | Notes |
|---|---:|---:|---|
| **Blood Native (`blood bench -O3`)** | **1,581.8 ns** (1.58 µs) | 2,850.3 ns (2.85 µs) | Peak RSS ~4.8 MiB |
| **Node.js v24 (V8 JS)** | 2,222.8 ns (2.22 µs) | **2,275.5 ns** (2.28 µs) | Native C++ `JSON.parse` |
| **Blood WASM (`0` host imports)** | 5,359.3 ns (5.36 µs) | 4,996.3 ns (5.00 µs) | Includes JS/WASM UTF-8 copy |
| **Python 3.15** | 8,799.4 ns (8.80 µs) | 9,979.5 ns (9.98 µs) | Standard `json` module |

### B. End-to-End Stdio NDJSON Pipeline (500 frames incl. process startup)

| Target | Median Wall Time | Throughput | Relative Speed |
|---|---:|---:|---:|
| **Blood Native (`--opt 3 --lto full`)** | **6.65 ms** | **75,188 frames/s** | **1.00x (baseline)** |
| **Node.js v24 Stdio Peer** | 36.82 ms | 13,580 frames/s | 5.54x slower |
| **Python 3.15 Stdio Peer** | 44.82 ms | 11,156 frames/s | 6.74x slower |

### C. Zero-Import WASM Footprint (`docs/blood_a2a.wasm`)

| Metric | Value |
|---|---:|
| Raw `.wasm` | **202,990 B** (198.2 KiB) |
| Gzip (`-9`) | **85,353 B** (83.4 KiB) |
| Brotli (`-q 11`) | **70,810 B** (69.2 KiB) |
| Host imports | **0** |
| Exported protocol functions | `a2a_dispatch`, `a2a_validate_card` |

## Optimization Log

Replacing repeated `Cursor.get_field` scans + pre-pass `skip_value()` in `validate_agent_card_json` with a single-pass `Cursor.next_field` loop and an inline zero-allocation byte comparator (`bytes_eq_str`), while keeping strict single-root trailing-garbage validation, reduced median Agent Card validation latency from `3,294 ns` to `2,850 ns` on native Blood (-13.5%) and from `5,936 ns` to `4,996 ns` on WASM (-15.8%).

## Reproducing Locally

```bash
blood build --release --opt z --lto full --target wasm32-unknown-unknown --emit cdylib -o docs/blood_a2a.wasm blood_a2a_wasm.a2a_dispatch
blood build --release --opt 3 --lto full -o bench/a2a_server_blood examples/a2a_server.blood
blood bench
node bench/bench_a2a.mjs
```
