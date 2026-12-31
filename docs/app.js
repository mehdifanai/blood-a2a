const DISPATCH_PRESETS = {
  tasks_send: JSON.stringify(
    {
      jsonrpc: "2.0",
      id: 1,
      method: "tasks/send",
      params: {
        id: "task-001",
        sessionId: "sess-browser",
        message: {
          role: "user",
          parts: [
            { type: "text", text: "Verify A2A task transitions and build a structured artifact." },
            { type: "file", file: { name: "notes.txt", mimeType: "text/plain", bytes: "aGVsbG8gYTJh" } },
            { type: "data", data: { priority: "high", region: "us-central" } },
          ],
        },
      },
    },
    null,
    2
  ),
  tasks_get: [
    JSON.stringify({
      jsonrpc: "2.0",
      id: 10,
      method: "tasks/send",
      params: {
        id: "task-fetch-1",
        sessionId: "sess-browser",
        message: { role: "user", parts: [{ type: "text", text: "Create task before tasks/get" }] },
      },
    }),
    JSON.stringify({
      jsonrpc: "2.0",
      id: 11,
      method: "tasks/get",
      params: { id: "task-fetch-1", historyLength: 2 },
    }),
  ].join("\n"),
  tasks_cancel: [
    JSON.stringify({
      jsonrpc: "2.0",
      id: 20,
      method: "tasks/send",
      params: {
        id: "task-cancel-1",
        metadata: { targetState: "working" },
        message: { role: "user", parts: [{ type: "text", text: "Long-running workflow" }] },
      },
    }),
    JSON.stringify({
      jsonrpc: "2.0",
      id: 21,
      method: "tasks/cancel",
      params: { id: "task-cancel-1" },
    }),
    JSON.stringify({
      jsonrpc: "2.0",
      id: 22,
      method: "tasks/cancel",
      params: { id: "task-cancel-1" },
    }),
  ].join("\n"),
  push_set: [
    JSON.stringify({
      jsonrpc: "2.0",
      id: 30,
      method: "tasks/send",
      params: {
        id: "task-push-1",
        metadata: { targetState: "working" },
        message: { role: "user", parts: [{ type: "text", text: "Register webhook on active task" }] },
      },
    }),
    JSON.stringify({
      jsonrpc: "2.0",
      id: 31,
      method: "tasks/pushNotification/set",
      params: {
        id: "task-push-1",
        pushNotificationConfig: {
          url: "https://hooks.example.org/a2a/notify",
          token: "whsec_demo_090",
          authentication: { schemes: ["Bearer"] },
        },
      },
    }),
    JSON.stringify({
      jsonrpc: "2.0",
      id: 32,
      method: "tasks/pushNotification/get",
      params: { id: "task-push-1" },
    }),
  ].join("\n"),
  send_subscribe: JSON.stringify(
    {
      jsonrpc: "2.0",
      id: "sse-40",
      method: "tasks/sendSubscribe",
      params: {
        id: "task-sse-1",
        sessionId: "sess-stream",
        message: {
          role: "user",
          parts: [{ type: "text", text: "Stream status and artifact SSE frames" }],
        },
      },
    },
    null,
    2
  ),
  invalid_transition: [
    JSON.stringify({
      jsonrpc: "2.0",
      id: 50,
      method: "tasks/send",
      params: {
        id: "task-terminal-1",
        message: { role: "user", parts: [{ type: "text", text: "Finalize task to completed" }] },
      },
    }),
    JSON.stringify({
      jsonrpc: "2.0",
      id: 51,
      method: "tasks/send",
      params: {
        id: "task-terminal-1",
        message: { role: "user", parts: [{ type: "text", text: "Illegal attempt to reopen completed task" }] },
      },
    }),
  ].join("\n"),
  malformed: "{not valid json-rpc 2.0",
};

const CARD_PRESETS = {
  valid: JSON.stringify(
    {
      name: "blood-a2a-reference-agent",
      description: "Pure-Blood v0.0.28 Agent2Agent (A2A) protocol runtime with compile-time effect capabilities.",
      url: "https://agents.example.org/a2a",
      version: "0.9.0",
      capabilities: {
        streaming: true,
        pushNotifications: true,
        stateTransitionHistory: true,
      },
      defaultInputModes: ["text/plain", "application/json"],
      defaultOutputModes: ["text/plain", "application/json"],
      skills: [
        {
          id: "task-echo",
          name: "Task Echo & Artifact Builder",
          description: "Executes A2A tasks across typed state transitions and returns ordered Part artifacts.",
          tags: ["a2a", "protocol", "blood"],
          examples: ["Summarize the latest task state transition log"],
        },
        {
          id: "card-audit",
          name: "Agent Card Validator",
          description: "Validates /.well-known/agent.json capability cards with path-level error diagnostics.",
          tags: ["validation", "schema", "discovery"],
        },
      ],
      authentication: {
        schemes: ["Bearer", "ApiKey"],
      },
    },
    null,
    2
  ),
  bad_url_name: JSON.stringify(
    {
      name: "   ",
      description: "Agent missing a valid name and using an unsafe URL scheme.",
      url: "ftp://insecure.example.org/a2a",
      version: "0.9.0",
      capabilities: { streaming: true, pushNotifications: false, stateTransitionHistory: true },
      defaultInputModes: ["text/plain"],
      defaultOutputModes: ["application/json"],
      skills: [
        { id: "only-skill", name: "Demo", description: "Demo skill", tags: ["demo"] },
      ],
      authentication: { schemes: ["Bearer"] },
    },
    null,
    2
  ),
  dup_skills: JSON.stringify(
    {
      name: "duplicate-skill-agent",
      description: "Contains colliding skill identifiers.",
      url: "https://agents.example.org/dup",
      version: "0.9.0",
      capabilities: { streaming: true, pushNotifications: false, stateTransitionHistory: true },
      defaultInputModes: ["text/plain"],
      defaultOutputModes: ["text/plain"],
      skills: [
        { id: "summarize", name: "Summarize A", description: "First summary skill", tags: ["nlp"] },
        { id: "translate", name: "Translate", description: "Translation skill", tags: ["nlp"] },
        { id: "summarize", name: "Summarize B", description: "Duplicate skill id", tags: ["nlp"] },
      ],
      authentication: { schemes: ["OAuth2"] },
    },
    null,
    2
  ),
  bad_types: JSON.stringify(
    {
      name: "schema-drift-agent",
      description: "Wrong boolean type in capabilities and empty authentication schemes.",
      url: "https://agents.example.org/drift",
      version: "0.9.0",
      capabilities: { streaming: "yes", pushNotifications: false, stateTransitionHistory: true },
      defaultInputModes: ["invalid-mime"],
      defaultOutputModes: ["text/plain"],
      skills: [
        { id: "sk-1", name: "Skill 1", description: "Missing tags", tags: [] },
      ],
      authentication: { schemes: [] },
    },
    null,
    2
  ),
  malformed: '{"name": "broken-json", "url": "https://example.org", ',
};

const enc = new TextEncoder();
const dec = new TextDecoder();

let wasmModule = null;
let wasmInstance = null;
let pushEnabled = false;
let streamingEnabled = true;
let traceSeq = 0;

const statusEl = document.getElementById("wasm-status");
const frameInputEl = document.getElementById("frame-input");
const frameOutputEl = document.getElementById("frame-output");
const inputBytesEl = document.getElementById("input-bytes");
const replyCodeEl = document.getElementById("reply-code");
const latencyEl = document.getElementById("latency-label");
const traceBody = document.getElementById("trace-body");
const traceCountEl = document.getElementById("trace-count");
const pushToggleBtn = document.getElementById("cap-push-toggle");
const streamToggleBtn = document.getElementById("cap-stream-toggle");
const capsMaskLabelEl = document.getElementById("caps-mask-label");

const cardInputEl = document.getElementById("card-input");
const cardBytesEl = document.getElementById("card-bytes");
const cardVerdictEl = document.getElementById("card-verdict");
const cardLatencyEl = document.getElementById("card-latency");
const cardSummaryEl = document.getElementById("card-summary");
const cardErrorsBody = document.getElementById("card-errors-body");

const browserBenchResultEl = document.getElementById("browser-bench-result");
const themeBtn = document.getElementById("theme-toggle");

function currentCapsMask() {
  return (pushEnabled ? 1 : 0) | (streamingEnabled ? 0 : 2);
}

function updateCapsUi() {
  const mask = currentCapsMask();
  pushToggleBtn.setAttribute("aria-pressed", String(pushEnabled));
  pushToggleBtn.classList.toggle("active", pushEnabled);
  pushToggleBtn.textContent = pushEnabled ? "PushNotifyCap: ON (Mock)" : "PushNotifyCap: OFF (-32003)";

  streamToggleBtn.setAttribute("aria-pressed", String(streamingEnabled));
  streamToggleBtn.classList.toggle("active", streamingEnabled);
  streamToggleBtn.textContent = streamingEnabled ? "Streaming SSE: ON" : "Streaming SSE: OFF (-32004)";

  capsMaskLabelEl.textContent = `caps_mask=${mask} · ${pushEnabled ? "MockPushNotifyCap" : "DeniedPushNotifyCap"}`;
}

function instantiateWasm() {
  const inst = new WebAssembly.Instance(wasmModule, {});
  if (typeof inst.exports.__wasm_call_ctors === "function") {
    inst.exports.__wasm_call_ctors();
  }
  wasmInstance = inst;
}

function callWasmExport(exportName, text, extraArg = null) {
  if (!wasmModule || !wasmInstance) {
    throw new Error("WASM module not loaded yet");
  }
  const e = wasmInstance.exports;
  const fn = e[exportName];
  if (typeof fn !== "function") {
    throw new Error(`Missing WASM export: ${exportName}`);
  }
  const inBytes = enc.encode(text);
  let outCap = 8192;
  let inPtr = 0;
  let outPtr = 0;
  try {
    inPtr = e.blood_alloc(inBytes.length || 1, 16) >>> 0;
    outPtr = e.blood_alloc(outCap, 16) >>> 0;
    if (!inPtr || !outPtr) throw new Error("blood_alloc returned 0");
    new Uint8Array(e.memory.buffer).set(inBytes, inPtr);
    let ret = extraArg === null
      ? fn(inPtr, inBytes.length, outPtr, outCap)
      : fn(inPtr, inBytes.length, extraArg, outPtr, outCap);
    if (ret < 0) {
      e.blood_free(outPtr, outCap);
      outPtr = 0;
      outCap = (-ret) + 64;
      outPtr = e.blood_alloc(outCap, 16) >>> 0;
      if (!outPtr) throw new Error("blood_alloc retry returned 0");
      ret = extraArg === null
        ? fn(inPtr, inBytes.length, outPtr, outCap)
        : fn(inPtr, inBytes.length, extraArg, outPtr, outCap);
    }
    if (ret <= 0) return { ret, text: "" };
    return { ret, text: dec.decode(new Uint8Array(e.memory.buffer, outPtr, ret)) };
  } catch (err) {
    instantiateWasm();
    throw err;
  } finally {
    if (e === wasmInstance.exports) {
      if (inPtr) e.blood_free(inPtr, inBytes.length || 1);
      if (outPtr) e.blood_free(outPtr, outCap);
    }
  }
}

function normalizeNdjson(raw) {
  const trimmed = raw.trim();
  if (!trimmed) return "";
  try {
    JSON.parse(trimmed);
    return trimmed.replace(/\r?\n/g, " ") + "\n";
  } catch {}
  return trimmed.split(/\r?\n/).map((l) => l.trim()).filter(Boolean).join("\n") + "\n";
}

function formatWireOutput(raw) {
  if (!raw.trim()) return "(no reply frame — notification accepted)";
  if (raw.startsWith("event:")) {
    return raw.trim();
  }
  return raw
    .trim()
    .split("\n")
    .map((line) => {
      try {
        return JSON.stringify(JSON.parse(line), null, 2);
      } catch {
        return line;
      }
    })
    .join("\n\n");
}

function summarizeDispatchOutcome(raw) {
  if (!raw.trim()) return { label: "notification (0 B)", isErr: false };
  if (raw.startsWith("event:")) {
    const events = raw.trim().split("\n\n").length;
    return { label: `SSE (${events} frames)`, isErr: false };
  }
  const lines = raw.trim().split("\n");
  let lastErr = null;
  let lastState = null;
  for (const line of lines) {
    try {
      const obj = JSON.parse(line);
      if (obj.error) lastErr = obj.error.code;
      if (obj.result?.status?.state) lastState = obj.result.status.state;
      else if (obj.result?.pushNotificationConfig) lastState = "push registered";
      else if (obj.result?.name) lastState = "agent card";
    } catch {}
  }
  if (lastErr !== null) return { label: `error ${lastErr}`, isErr: true };
  return { label: lastState ? `ok · ${lastState}` : "ok", isErr: false };
}

function detectMethodName(ndjson) {
  const lines = ndjson.trim().split("\n").filter(Boolean);
  if (lines.length > 1) {
    try {
      const last = JSON.parse(lines[lines.length - 1]);
      return `${last.method || "batch"} (${lines.length} lines)`;
    } catch {
      return `batch (${lines.length} lines)`;
    }
  }
  try {
    const obj = JSON.parse(lines[0] || "");
    return obj.method || "(invalid)";
  } catch {
    return "(malformed JSON)";
  }
}

function runDispatch() {
  const normalized = normalizeNdjson(frameInputEl.value);
  inputBytesEl.textContent = `${enc.encode(normalized).length} B`;
  const mask = currentCapsMask();
  try {
    const t0 = performance.now();
    const { text } = callWasmExport("a2a_dispatch", normalized, mask);
    const us = (performance.now() - t0) * 1000;
    frameOutputEl.textContent = formatWireOutput(text);
    const outcome = summarizeDispatchOutcome(text);
    replyCodeEl.textContent = outcome.label;
    replyCodeEl.className = `status-pill ${outcome.isErr ? "err" : "ok"}`;
    latencyEl.textContent = `${us.toFixed(1)} us`;

    traceSeq += 1;
    if (traceSeq === 1) traceBody.innerHTML = "";
    const tr = document.createElement("tr");
    const cells = [
      String(traceSeq),
      detectMethodName(normalized),
      pushEnabled ? "ON (Mock)" : "OFF (Denied)",
      outcome.label,
      `${us.toFixed(1)} us`,
    ];
    cells.forEach((val) => {
      const td = document.createElement("td");
      td.textContent = val;
      tr.appendChild(td);
    });
    traceBody.prepend(tr);
    while (traceBody.children.length > 12) traceBody.lastChild.remove();
    traceCountEl.textContent = `${traceSeq} ${traceSeq === 1 ? "dispatch" : "dispatches"}`;
  } catch (err) {
    frameOutputEl.textContent = `WASM dispatch error: ${err.message}`;
    replyCodeEl.textContent = "error";
    replyCodeEl.className = "status-pill err";
  }
}

function runCardValidation() {
  const raw = cardInputEl.value;
  cardBytesEl.textContent = `${enc.encode(raw).length} B`;
  try {
    const t0 = performance.now();
    const { text } = callWasmExport("a2a_validate_card", raw, null);
    const us = (performance.now() - t0) * 1000;
    const report = JSON.parse(text);
    cardLatencyEl.textContent = `${us.toFixed(1)} us`;
    cardVerdictEl.textContent = report.valid ? "VALID" : `INVALID (${report.errorCount})`;
    cardVerdictEl.className = `status-pill ${report.valid ? "ok" : "err"}`;
    cardSummaryEl.textContent = report.valid
      ? `Agent "${report.agentName}" passed strict A2A card validation (${report.skillCount} skills, 0 errors).`
      : `Validation failed with ${report.errorCount} issue${report.errorCount === 1 ? "" : "s"} (skills parsed: ${report.skillCount}).`;

    cardErrorsBody.innerHTML = "";
    if (!report.errors || report.errors.length === 0) {
      const tr = document.createElement("tr");
      const td = document.createElement("td");
      td.colSpan = 3;
      td.className = "empty-row";
      td.textContent = "No validation errors — Agent Card conforms to blood-a2a v0.9.0 schema.";
      tr.appendChild(td);
      cardErrorsBody.appendChild(tr);
    } else {
      for (const err of report.errors) {
        const tr = document.createElement("tr");
        [err.path, err.code, err.message].forEach((val) => {
          const td = document.createElement("td");
          td.textContent = val;
          tr.appendChild(td);
        });
        cardErrorsBody.appendChild(tr);
      }
    }
  } catch (err) {
    cardVerdictEl.textContent = "error";
    cardVerdictEl.className = "status-pill err";
    cardSummaryEl.textContent = `WASM validator error: ${err.message}`;
  }
}

function runBrowserBenchmark() {
  if (!wasmInstance) {
    browserBenchResultEl.textContent = "WASM module not loaded yet.";
    return;
  }
  const N = 1000;
  const sendLine = JSON.stringify({
    jsonrpc: "2.0",
    id: 1,
    method: "tasks/send",
    params: {
      id: "bench-browser-1",
      sessionId: "sess-browser",
      message: { role: "user", parts: [{ type: "text", text: "Browser WASM benchmark" }] },
    },
  }) + "\n";
  const cardText = CARD_PRESETS.valid;

  for (let i = 0; i < 50; i++) {
    callWasmExport("a2a_dispatch", sendLine, 1);
    callWasmExport("a2a_validate_card", cardText, null);
  }

  const t0 = performance.now();
  for (let i = 0; i < N; i++) callWasmExport("a2a_dispatch", sendLine, 1);
  const sendMs = performance.now() - t0;

  const t1 = performance.now();
  for (let i = 0; i < N; i++) callWasmExport("a2a_validate_card", cardText, null);
  const cardMs = performance.now() - t1;

  const sendUs = (sendMs * 1000) / N;
  const cardUs = (cardMs * 1000) / N;
  const sendOps = Math.round((N / sendMs) * 1000).toLocaleString("en-US");
  const cardOps = Math.round((N / cardMs) * 1000).toLocaleString("en-US");
  browserBenchResultEl.textContent =
    `Live browser WASM (${N} ops each): a2a_dispatch ${sendUs.toFixed(2)} us/op (${sendOps} ops/s) · a2a_validate_card ${cardUs.toFixed(2)} us/op (${cardOps} ops/s)`;
}

function setupTabs() {
  const tabDispatch = document.getElementById("tab-dispatch");
  const tabCard = document.getElementById("tab-card");
  const panelDispatch = document.getElementById("panel-dispatch");
  const panelCard = document.getElementById("panel-card");

  function activate(which) {
    const isDispatch = which === "dispatch";
    tabDispatch.classList.toggle("active", isDispatch);
    tabDispatch.setAttribute("aria-selected", String(isDispatch));
    panelDispatch.hidden = !isDispatch;

    tabCard.classList.toggle("active", !isDispatch);
    tabCard.setAttribute("aria-selected", String(!isDispatch));
    panelCard.hidden = isDispatch;

    if (!isDispatch && wasmInstance) {
      runCardValidation();
    }
  }

  tabDispatch.addEventListener("click", () => activate("dispatch"));
  tabCard.addEventListener("click", () => activate("card"));
}

function setupCopyButton(btnId, sourceId) {
  const btn = document.getElementById(btnId);
  const src = document.getElementById(sourceId);
  btn.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(src.textContent || "");
      const prev = btn.textContent;
      btn.textContent = "Copied";
      setTimeout(() => { btn.textContent = prev; }, 1400);
    } catch {}
  });
}

async function init() {
  frameInputEl.value = DISPATCH_PRESETS.tasks_send;
  cardInputEl.value = CARD_PRESETS.valid;
  updateCapsUi();
  setupTabs();
  setupCopyButton("copy-quickstart", "quickstart-cmd");
  setupCopyButton("copy-embed", "embed-snippet");

  document.querySelectorAll(".preset-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.querySelectorAll(".preset-btn").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      frameInputEl.value = DISPATCH_PRESETS[btn.dataset.preset] || "";
      if (wasmInstance) runDispatch();
    });
  });

  document.querySelectorAll(".card-preset-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.querySelectorAll(".card-preset-btn").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      cardInputEl.value = CARD_PRESETS[btn.dataset.cardPreset] || "";
      if (wasmInstance) runCardValidation();
    });
  });

  pushToggleBtn.addEventListener("click", () => {
    pushEnabled = !pushEnabled;
    updateCapsUi();
    if (wasmInstance) runDispatch();
  });

  streamToggleBtn.addEventListener("click", () => {
    streamingEnabled = !streamingEnabled;
    updateCapsUi();
    if (wasmInstance) runDispatch();
  });

  document.getElementById("run-dispatch").addEventListener("click", runDispatch);
  document.getElementById("clear-trace").addEventListener("click", () => {
    traceSeq = 0;
    traceCountEl.textContent = "0 dispatches";
    traceBody.innerHTML = '<tr><td colspan="5" class="empty-row">Trace cleared. Run a preset above.</td></tr>';
  });
  document.getElementById("run-validate").addEventListener("click", runCardValidation);
  document.getElementById("run-browser-bench").addEventListener("click", runBrowserBenchmark);

  themeBtn.addEventListener("click", () => {
    const cur = document.documentElement.getAttribute("data-theme") || "dark";
    const next = cur === "dark" ? "light" : "dark";
    document.documentElement.setAttribute("data-theme", next);
    themeBtn.textContent = next === "dark" ? "Light theme" : "Dark theme";
  });

  try {
    const resp = await fetch("blood_a2a.wasm");
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    const bytes = await resp.arrayBuffer();
    wasmModule = await WebAssembly.compile(bytes);
    instantiateWasm();
    statusEl.textContent = `ready (${(bytes.byteLength / 1024).toFixed(1)} KiB live WASM)`;
    runDispatch();
  } catch (err) {
    statusEl.textContent = `unavailable (${err.message})`;
    frameOutputEl.textContent = `Failed to load blood_a2a.wasm: ${err.message}`;
  }
}

init();
