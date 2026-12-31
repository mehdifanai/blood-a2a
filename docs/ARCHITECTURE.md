# Architecture of `blood-a2a` v0.9.0

`blood-a2a` structures the Agent2Agent (A2A `v0.1.0`) protocol into four cleanly separated layers so the exact same Blood source compiles into a native NDJSON stdio daemon and a zero-import `wasm32-unknown-unknown` cdylib.

## 1. Module Layout

| File | Role |
|---|---|
| `package.blood` | Package manifest pinned to Blood `0.0.28`, declaring `.Stdio` + `.Env` caps, FFI exports (`a2a_dispatch`, `a2a_validate_card`), and `pkg/verify` test dependency. |
| `lib.blood` | Core A2A domain types, single-pass Agent Card validator, typed task state machine, algebraic-effect services/layers, JSON-RPC 2.0 + SSE wire engine, incremental stdio loop, and native `blood bench` benchmarks. |
| `wasm_bridge.blood` | C-ABI `@export` entrypoints (`a2a_dispatch`, `a2a_validate_card`) translating `(ptr, len)` slices to Blood buffers with negative-length retry sizing. |
| `examples/a2a_server.blood` | Runnable native stdio NDJSON server wiring `std.sys.Host` with fail-closed `DeniedPushNotifyCap` by default (opt-in `--allow-push`). |
| `lib_tests.blood` | 29 unit/integration tests + 3 randomized `pkg/verify` property checks. |

## 2. Compile-Time Algebraic-Effect Capability Boundaries

```
  handle_a2a_frame  ──── needs { TaskStoreCap, PushNotifyCap }
        │
        ├── inspect_task_readonly  ──── needs { TaskStoreCap } ONLY
        │       (statically forbidden from invoking PushNotifyCap or AgentTransport)
        │
        ├── TaskStoreCap  ◀── InMemoryTaskStoreCap (Shared<Mutex<Map<str, Task>>>)
        │
        └── PushNotifyCap ◀── DeniedPushNotifyCap  (default fail-closed -> -32003)
                          ◀── MockPushNotifyCap    (opt-in via caps_mask bit 0 / --allow-push)
```

- **Least privilege by construction**: Any helper that only inspects task metadata (`inspect_task_readonly`) declares `needs { TaskStoreCap }`. Attempting to call `PushNotifyCap.register_push` inside it is a compile-time effect error, not a runtime check that can be bypassed.
- **Isolated state per `provide` scope**: Each `provide { InMemoryTaskStoreCap, ... }` allocates a fresh `Shared<Mutex<TaskStoreState>>`. In the native stdio server, one `provide` wraps the full session; in `a2a_dispatch` (WASM), one `provide` wraps the multi-line NDJSON batch so chained calls (`tasks/send` -> `tasks/get` -> `tasks/cancel`) share state while leaking zero memory across separate WASM invocations.

## 3. Typed Task State Machine

Legal transitions enforced by `is_valid_transition(from, to)`:

| From \ To | `Submitted` | `Working` | `InputRequired` | `Completed` | `Failed` | `Canceled` |
|---|:---:|:---:|:---:|:---:|:---:|:---:|
| `Submitted` | ✗ | ✓ | ✓ | ✓ | ✓ | ✓ |
| `Working` | ✗ | ✓ | ✓ | ✓ | ✓ | ✓ |
| `InputRequired` | ✗ | ✓ | ✗ | ✓ | ✓ | ✓ |
| `Completed` (terminal) | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ |
| `Failed` (terminal) | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ |
| `Canceled` (terminal) | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ |

Every accepted transition appends a `StateTransition { from, to, timestamp, reason }` to `task.transitions`. Attempting `tasks/cancel` on a terminal task returns A2A error `-32002` (`TaskNotCancelable`); attempting `tasks/send` on a terminal task returns `-32602` with the exact rejected edge (`Illegal state transition: completed -> working`).

## 4. Single-Pass Agent Card Validator

`validate_agent_card_json` first verifies a single complete JSON root with zero trailing non-whitespace bytes, then scans raw UTF-8 JSON bytes in a single pass via `std.json.Cursor.next_field` (matching `Field.key_raw` with an inline zero-allocation byte comparator) and runs A2A `v0.1.0` semantic checks (`validate_agent_card`) covering:

- Required non-empty `name` and `version`
- Required `http://` / `https://` `url` scheme and host validation (rejecting control characters, whitespace, and unsafe schemes such as `ftp://` or `javascript:`)
- Required `capabilities` object with boolean flags (`streaming`, `pushNotifications`, `stateTransitionHistory`)
- Required non-empty `skills[]` with unique non-empty `id` and non-empty `name`
- Optional A2A `v0.1.0` fields validated when provided: `description`, `defaultInputModes` / `defaultOutputModes` (accepting both `"text"`/`"file"`/`"data"` mode tokens and RFC 6838 `type/subtype` MIME types), `skills[].tags`, and `authentication.schemes[]`

## 5. Zero-Import WebAssembly ABI

`docs/blood_a2a.wasm` is compiled with `--target wasm32-unknown-unknown --emit cdylib --release --opt z --lto full` and declares **0 host imports**:

- `blood_alloc(size, align) -> ptr` / `blood_free(ptr, size)`: linear-memory scratch allocation.
- `a2a_dispatch(in_ptr, in_len, caps_mask, out_ptr, out_cap) -> i32`: dispatches NDJSON lines; bit 0 of `caps_mask` enables `MockPushNotifyCap` (default `0` = `DeniedPushNotifyCap`), bit 1 disables SSE streaming (`-32004`). Returns bytes written or `-required_len` when `out_cap` must grow.
- `a2a_validate_card(in_ptr, in_len, out_ptr, out_cap) -> i32`: validates an Agent Card JSON document and writes `CardValidationReport` JSON into `out_ptr`.
