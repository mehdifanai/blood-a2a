#!/usr/bin/env node
/**
 * Fair peer benchmark & conformance verification suite for blood-a2a v0.9.0.
 *
 * Compares:
 *   - blood-a2a native binary (compiled with `blood build --release --opt 3 --lto full`)
 *   - blood-a2a zero-import WASM (`docs/blood_a2a.wasm`, `--opt z --lto full`)
 *   - Node.js A2A peer (`bench/peer_node.mjs`)
 *   - Python 3 A2A peer (`bench/peer_py.py`)
 *
 * Privacy-safe: records generic OS/architecture only (never CPU SKU, OS build,
 * hostname, or local user paths).
 */
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { spawn, spawnSync } from "node:child_process";
import { performance } from "node:perf_hooks";
import { fileURLToPath } from "node:url";
import { createA2aEngine, validateAgentCardJson } from "./peer_node.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const WASM_PATH = path.resolve(process.argv[2] || path.join(ROOT, "docs", "blood_a2a.wasm"));
const NATIVE_BIN = path.join(__dirname, process.platform === "win32" ? "a2a_server_blood.exe" : "a2a_server_blood");
const NODE_PEER = path.join(__dirname, "peer_node.mjs");
const PY_PEER = path.join(__dirname, "peer_py.py");
const PY_CMD = process.platform === "win32" ? "python" : "python3";

const enc = new TextEncoder();
const dec = new TextDecoder();

function genericPlatform() {
  const osLabel = process.platform === "win32" ? "Windows" : process.platform === "darwin" ? "macOS" : "Linux";
  const archLabel = process.arch === "x64" ? "x64" : process.arch === "arm64" ? "arm64" : process.arch;
  return `${osLabel} ${archLabel}`;
}

function median(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
}

function loadWasmBridge() {
  const rawBytes = fs.readFileSync(WASM_PATH);
  const mod = new WebAssembly.Module(rawBytes);
  const imports = WebAssembly.Module.imports(mod);
  const exportsList = WebAssembly.Module.exports(mod).map((e) => e.name);
  if (imports.length !== 0) {
    throw new Error(`Expected 0 WASM imports, got ${imports.length}`);
  }
  const inst = new WebAssembly.Instance(mod, {});
  if (inst.exports.__wasm_call_ctors) inst.exports.__wasm_call_ctors();
  const e = inst.exports;

  function callExport(fnName, text, extraArg = null) {
    const inBytes = enc.encode(text);
    let outCap = 8192;
    const inPtr = e.blood_alloc(inBytes.length || 1, 16) >>> 0;
    let outPtr = e.blood_alloc(outCap, 16) >>> 0;
    try {
      new Uint8Array(e.memory.buffer).set(inBytes, inPtr);
      let ret = extraArg === null
        ? e[fnName](inPtr, inBytes.length, outPtr, outCap)
        : e[fnName](inPtr, inBytes.length, extraArg, outPtr, outCap);
      if (ret < 0) {
        e.blood_free(outPtr, outCap);
        outCap = (-ret) + 64;
        outPtr = e.blood_alloc(outCap, 16) >>> 0;
        ret = extraArg === null
          ? e[fnName](inPtr, inBytes.length, outPtr, outCap)
          : e[fnName](inPtr, inBytes.length, extraArg, outPtr, outCap);
      }
      if (ret <= 0) return "";
      return dec.decode(new Uint8Array(e.memory.buffer, outPtr, ret));
    } finally {
      e.blood_free(inPtr, inBytes.length || 1);
      e.blood_free(outPtr, outCap);
    }
  }

  return {
    rawBytes: rawBytes.length,
    gzipBytes: zlib.gzipSync(rawBytes, { level: 9 }).length,
    brotliBytes: zlib.brotliCompressSync(rawBytes, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 11 } }).length,
    importsCount: imports.length,
    exportsList,
    dispatch: (text, capsMask = 0) => callExport("a2a_dispatch", text, capsMask),
    validateCard: (text) => callExport("a2a_validate_card", text, null),
  };
}

function runStdioBatch(cmd, args, ndjsonPayload) {
  return new Promise((resolve, reject) => {
    const t0 = performance.now();
    const proc = spawn(cmd, args, { stdio: ["pipe", "pipe", "pipe"] });
    let stdout = "";
    let stderr = "";
    proc.stdout.setEncoding("utf8");
    proc.stderr.setEncoding("utf8");
    proc.stdout.on("data", (d) => { stdout += d; });
    proc.stderr.on("data", (d) => { stderr += d; });
    proc.on("error", reject);
    proc.on("close", (code) => {
      const elapsedMs = performance.now() - t0;
      if (code !== 0) {
        reject(new Error(`${cmd} exited with ${code}: ${stderr}`));
      } else {
        resolve({ elapsedMs, stdout });
      }
    });
    proc.stdin.end(ndjsonPayload);
  });
}

async function verifyConformance(wasm) {
  const validCard = JSON.stringify({
    name: "blood-a2a-reference-agent",
    description: "Pure-Blood v0.0.28 Agent2Agent (A2A) protocol runtime.",
    url: "https://agents.example.org/a2a",
    version: "0.9.0",
    capabilities: { streaming: true, pushNotifications: true, stateTransitionHistory: true },
    defaultInputModes: ["text/plain", "application/json"],
    defaultOutputModes: ["text/plain", "application/json"],
    skills: [
      { id: "task-echo", name: "Task Echo", description: "Echo task", tags: ["a2a", "protocol", "blood"] },
      { id: "card-audit", name: "Card Audit", description: "Validate card", tags: ["validation", "schema"] },
    ],
    authentication: { schemes: ["Bearer", "ApiKey"] },
  });
  const brokenCard = JSON.stringify({
    name: "",
    description: "Broken",
    url: "ftp://bad.example/a2a",
    version: "0.9.0",
    capabilities: { streaming: true, pushNotifications: false, stateTransitionHistory: true },
    defaultInputModes: ["text/plain"],
    defaultOutputModes: ["text/plain"],
    skills: [
      { id: "dup", name: "A", description: "D", tags: ["x"] },
      { id: "dup", name: "B", description: "D", tags: ["y"] },
    ],
    authentication: { schemes: [] },
  });

  // Verify WASM card validation vs Node peer
  const wValid = JSON.parse(wasm.validateCard(validCard));
  const nValid = validateAgentCardJson(validCard);
  if (!wValid.valid || !nValid.valid) throw new Error("Valid card failed validation");

  const wBroken = JSON.parse(wasm.validateCard(brokenCard));
  const nBroken = validateAgentCardJson(brokenCard);
  if (wBroken.valid || nBroken.valid || wBroken.errorCount < 4) {
    throw new Error(`Broken card validation mismatch: ${JSON.stringify(wBroken)}`);
  }

  // Verify WASM dispatch & capability gating (-32003 when capsMask=0, ok when capsMask=1)
  const capBatch = [
    JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tasks/send", params: { id: "t-cap", metadata: { targetState: "working" }, message: { role: "user", parts: [{ type: "text", text: "cap test" }] } } }),
    JSON.stringify({ jsonrpc: "2.0", id: 2, method: "tasks/pushNotification/set", params: { id: "t-cap", pushNotificationConfig: { url: "https://hooks.example.org/cb", token: "secret" } } }),
    JSON.stringify({ jsonrpc: "2.0", id: 3, method: "tasks/cancel", params: { id: "t-cap" } }),
    JSON.stringify({ jsonrpc: "2.0", id: 4, method: "tasks/cancel", params: { id: "t-cap" } }),
  ].join("\n") + "\n";

  const wDenied = wasm.dispatch(capBatch, 0).trim().split("\n").map((l) => JSON.parse(l));
  if (wDenied[1]?.error?.code !== -32003) throw new Error(`Expected -32003 under DeniedPushNotifyCap, got ${JSON.stringify(wDenied[1])}`);
  if (wDenied[2]?.result?.status?.state !== "canceled") throw new Error("Expected canceled state");
  if (wDenied[3]?.error?.code !== -32002) throw new Error("Expected -32002 on second cancel");

  const wAllowed = wasm.dispatch(capBatch, 1).trim().split("\n").map((l) => JSON.parse(l));
  if (wAllowed[1]?.result?.pushNotificationConfig?.url !== "https://hooks.example.org/cb") {
    throw new Error(`Expected push config under MockPushNotifyCap, got ${JSON.stringify(wAllowed[1])}`);
  }

  // Verify stdio native, Node, and Python peers produce matching responses
  const stdioPeers = [
    { name: "blood-native", cmd: NATIVE_BIN, args: [] },
    { name: "node", cmd: process.execPath, args: [NODE_PEER] },
    { name: "python", cmd: PY_CMD, args: [PY_PEER] },
  ];
  for (const peer of stdioPeers) {
    if (peer.name === "blood-native" && !fs.existsSync(NATIVE_BIN)) continue;
    const { stdout } = await runStdioBatch(peer.cmd, peer.args, capBatch);
    const lines = stdout.trim().split("\n").map((l) => JSON.parse(l));
    if (lines.length !== 4 || lines[1]?.error?.code !== -32003 || lines[2]?.result?.status?.state !== "canceled" || lines[3]?.error?.code !== -32002) {
      throw new Error(`Conformance failed for ${peer.name}: ${stdout}`);
    }
  }
  return { validCard, brokenCard };
}

function generateSvgChart(results) {
  const sendBars = [
    { label: "Blood Native (-O3)", ns: results.inproc.tasks_send_ns.blood_native, color: "#ff4157", note: "blood bench" },
    { label: "Node.js V8 JS", ns: results.inproc.tasks_send_ns.node_js, color: "#6cd49c", note: "in-process" },
    { label: "Blood WASM (0 imports)", ns: results.inproc.tasks_send_ns.blood_wasm, color: "#f59e0b", note: "WASM ABI + copy" },
    { label: "Python 3", ns: results.inproc.tasks_send_ns.python, color: "#60a5fa", note: "in-process" },
  ].filter((b) => typeof b.ns === "number");

  const stdioBars = [
    { label: "Blood Native Binary", ms: results.stdio_500_frames_ms.blood_native, color: "#ff4157" },
    { label: "Node.js Stdio Peer", ms: results.stdio_500_frames_ms.node_js, color: "#6cd49c" },
    { label: "Python 3 Stdio Peer", ms: results.stdio_500_frames_ms.python, color: "#60a5fa" },
  ].filter((b) => typeof b.ms === "number");

  const maxNs = Math.max(...sendBars.map((b) => b.ns), 1);
  const maxMs = Math.max(...stdioBars.map((b) => b.ms), 1);

  const fmtNs = (ns) => (ns >= 1000 ? `${(ns / 1000).toFixed(2)} us` : `${ns.toFixed(0)} ns`);
  const fmtMs = (ms) => `${ms.toFixed(1)} ms`;

  const rowH = 38;
  const barX = 220;
  const barMaxW = 470;

  let sendRows = "";
  sendBars.forEach((b, i) => {
    const y = 104 + i * rowH;
    const w = Math.max(12, Math.round((b.ns / maxNs) * barMaxW));
    sendRows += `
    <text x="24" y="${y + 18}" fill="#efede7" font-family="'Segoe UI', system-ui, sans-serif" font-size="13" font-weight="600">${b.label}</text>
    <rect x="${barX}" y="${y + 3}" width="${barMaxW}" height="22" rx="4" fill="#1b1918"/>
    <rect x="${barX}" y="${y + 3}" width="${w}" height="22" rx="4" fill="${b.color}"/>
    <text x="${barX + w + 10}" y="${y + 18}" fill="#efede7" font-family="'Cascadia Code', Consolas, monospace" font-size="12.5" font-weight="700">${fmtNs(b.ns)}/op</text>`;
  });

  const stdioStartY = 304;
  let stdioRows = "";
  stdioBars.forEach((b, i) => {
    const y = stdioStartY + i * rowH;
    const w = Math.max(12, Math.round((b.ms / maxMs) * barMaxW));
    const fps = Math.round((500 / b.ms) * 1000).toLocaleString("en-US");
    stdioRows += `
    <text x="24" y="${y + 18}" fill="#efede7" font-family="'Segoe UI', system-ui, sans-serif" font-size="13" font-weight="600">${b.label}</text>
    <rect x="${barX}" y="${y + 3}" width="${barMaxW}" height="22" rx="4" fill="#1b1918"/>
    <rect x="${barX}" y="${y + 3}" width="${w}" height="22" rx="4" fill="${b.color}"/>
    <text x="${barX + w + 10}" y="${y + 18}" fill="#efede7" font-family="'Cascadia Code', Consolas, monospace" font-size="12.5" font-weight="700">${fmtMs(b.ms)} (${fps} f/s)</text>`;
  });

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 860 492" width="860" height="492" role="img" aria-label="blood-a2a v0.9.0 peer benchmark comparison">
  <title>blood-a2a v0.9.0 Peer Benchmarks</title>
  <rect width="860" height="492" rx="10" fill="#090909" stroke="#2a2725" stroke-width="1.5"/>
  <text x="24" y="38" fill="#efede7" font-family="'Segoe UI', system-ui, sans-serif" font-size="19" font-weight="800" letter-spacing="-0.4">blood-a2a v0.9.0 — Fair Peer Benchmarks</text>
  <text x="24" y="59" fill="#a6a29a" font-family="'Segoe UI', system-ui, sans-serif" font-size="12.5">${results.platform} · Blood v0.0.28 · Node ${results.runtimes.node} · ${results.runtimes.python} · Lower is faster</text>

  <line x1="24" y1="74" x2="836" y2="74" stroke="#2a2725" stroke-width="1"/>
  <text x="24" y="94" fill="#ff4157" font-family="'Cascadia Code', Consolas, monospace" font-size="12" font-weight="700">A. A2A tasks/send Direct Dispatch Latency (median per task, lower is faster)</text>
  ${sendRows}

  <line x1="24" y1="272" x2="836" y2="272" stroke="#2a2725" stroke-width="1"/>
  <text x="24" y="294" fill="#ff4157" font-family="'Cascadia Code', Consolas, monospace" font-size="12" font-weight="700">B. End-to-End Stdio NDJSON Pipeline (500 A2A tasks/send + tasks/get frames incl. startup)</text>
  ${stdioRows}

  <line x1="24" y1="430" x2="836" y2="430" stroke="#2a2725" stroke-width="1"/>
  <text x="24" y="452" fill="#a6a29a" font-family="'Cascadia Code', Consolas, monospace" font-size="11.5">WASM artifact: ${(results.wasm.rawBytes / 1024).toFixed(1)} KiB raw · ${(results.wasm.gzipBytes / 1024).toFixed(1)} KiB gzip · ${(results.wasm.brotliBytes / 1024).toFixed(1)} KiB Brotli · 0 host imports</text>
  <text x="24" y="472" fill="#a6a29a" font-family="'Cascadia Code', Consolas, monospace" font-size="11.5">Card validation (median): Blood Native ${(results.inproc.validate_card_ns.blood_native / 1000).toFixed(2)} us · Node.js ${(results.inproc.validate_card_ns.node_js / 1000).toFixed(2)} us · Blood WASM ${(results.inproc.validate_card_ns.blood_wasm / 1000).toFixed(2)} us · Python ${(results.inproc.validate_card_ns.python / 1000).toFixed(2)} us</text>
</svg>
`;
}

async function main() {
  const wasm = loadWasmBridge();
  const { validCard } = await verifyConformance(wasm);
  console.log("Conformance check passed across WASM, native Blood, Node.js, and Python peers.");

  // 1. Direct in-process benchmarks (2,000 iterations x 5 rounds)
  const ITERS = 2000;
  const ROUNDS = 5;
  const sendFrame = JSON.stringify({
    jsonrpc: "2.0",
    id: 1,
    method: "tasks/send",
    params: {
      id: "task-bench-1",
      sessionId: "sess-bench",
      message: { role: "user", parts: [{ type: "text", text: "Benchmark A2A task dispatch" }] },
    },
  }) + "\n";

  // Warmup WASM & Node
  for (let i = 0; i < 200; i++) {
    wasm.dispatch(sendFrame, 1);
    wasm.validateCard(validCard);
    const eng = createA2aEngine({ allowPush: true });
    eng(sendFrame);
    JSON.stringify(validateAgentCardJson(validCard));
  }

  const wasmSendRuns = [];
  const wasmCardRuns = [];
  const nodeSendRuns = [];
  const nodeCardRuns = [];

  for (let r = 0; r < ROUNDS; r++) {
    let t0 = performance.now();
    for (let i = 0; i < ITERS; i++) wasm.dispatch(sendFrame, 1);
    wasmSendRuns.push(((performance.now() - t0) * 1e6) / ITERS);

    t0 = performance.now();
    for (let i = 0; i < ITERS; i++) wasm.validateCard(validCard);
    wasmCardRuns.push(((performance.now() - t0) * 1e6) / ITERS);

    t0 = performance.now();
    for (let i = 0; i < ITERS; i++) {
      const eng = createA2aEngine({ allowPush: true });
      eng(sendFrame);
    }
    nodeSendRuns.push(((performance.now() - t0) * 1e6) / ITERS);

    t0 = performance.now();
    for (let i = 0; i < ITERS; i++) JSON.stringify(validateAgentCardJson(validCard));
    nodeCardRuns.push(((performance.now() - t0) * 1e6) / ITERS);
  }

  // Python in-process benchmark
  const pyProc = spawnSync(PY_CMD, [PY_PEER, "--bench-inproc", String(ITERS), String(ROUNDS)], { encoding: "utf8" });
  if (pyProc.status !== 0) throw new Error(`Python bench failed: ${pyProc.stderr}`);
  const pyInproc = JSON.parse(pyProc.stdout.trim());

  // Blood native `blood bench` (if blood binary available in PATH or standard Windows install)
  let bloodNativeSendNs = null;
  let bloodNativeCardNs = null;
  const winDefaultBlood = process.env.LOCALAPPDATA
    ? path.join(process.env.LOCALAPPDATA, "Programs", "Blood", "bin", "blood.exe")
    : "";
  const bloodCmd = process.env.BLOOD_BIN || (process.platform === "win32" && winDefaultBlood && fs.existsSync(winDefaultBlood) ? winDefaultBlood : "blood");
  const bb = spawnSync(bloodCmd, ["bench"], { cwd: ROOT, encoding: "utf8" });
  if (bb.status === 0) {
    for (const line of bb.stdout.split(/\r?\n/)) {
      const mSend = line.match(/bench_a2a_tasks_send\s+([\d.]+)/);
      if (mSend) bloodNativeSendNs = parseFloat(mSend[1]);
      const mCard = line.match(/bench_a2a_validate_card\s+([\d.]+)/);
      if (mCard) bloodNativeCardNs = parseFloat(mCard[1]);
    }
  }

  // 2. End-to-end stdio NDJSON benchmark (500 frames: 250 tasks/send + 250 tasks/get, 5 rounds + warmup)
  const batchLines = [];
  for (let i = 0; i < 250; i++) {
    batchLines.push(JSON.stringify({
      jsonrpc: "2.0",
      id: i * 2 + 1,
      method: "tasks/send",
      params: {
        id: `task-p-${i}`,
        sessionId: "sess-pipe",
        message: { role: "user", parts: [{ type: "text", text: `Pipeline task payload #${i}` }] },
      },
    }));
    batchLines.push(JSON.stringify({
      jsonrpc: "2.0",
      id: i * 2 + 2,
      method: "tasks/get",
      params: { id: `task-p-${i}` },
    }));
  }
  const batchPayload = batchLines.join("\n") + "\n";

  const stdioPeers = [
    { key: "blood_native", cmd: NATIVE_BIN, args: [] },
    { key: "node_js", cmd: process.execPath, args: [NODE_PEER] },
    { key: "python", cmd: PY_CMD, args: [PY_PEER] },
  ];
  const stdioMedianMs = {};
  for (const peer of stdioPeers) {
    if (peer.key === "blood_native" && !fs.existsSync(NATIVE_BIN)) continue;
    await runStdioBatch(peer.cmd, peer.args, batchPayload); // warmup
    const times = [];
    for (let r = 0; r < ROUNDS; r++) {
      const { elapsedMs, stdout } = await runStdioBatch(peer.cmd, peer.args, batchPayload);
      const count = stdout.trim().split("\n").length;
      if (count !== 500) throw new Error(`${peer.key} returned ${count} lines instead of 500`);
      times.push(elapsedMs);
    }
    stdioMedianMs[peer.key] = Number(median(times).toFixed(2));
  }

  const pyVer = spawnSync(PY_CMD, ["--version"], { encoding: "utf8" }).stdout.trim() || "Python 3";
  const results = {
    version: "0.9.0",
    platform: genericPlatform(),
    runtimes: {
      blood: "0.0.28",
      node: process.version,
      python: pyVer,
    },
    wasm: {
      rawBytes: wasm.rawBytes,
      gzipBytes: wasm.gzipBytes,
      brotliBytes: wasm.brotliBytes,
      importsCount: wasm.importsCount,
      exports: wasm.exportsList,
    },
    inproc: {
      iterations: ITERS,
      rounds: ROUNDS,
      tasks_send_ns: {
        blood_native: bloodNativeSendNs,
        blood_wasm: Number(median(wasmSendRuns).toFixed(1)),
        node_js: Number(median(nodeSendRuns).toFixed(1)),
        python: pyInproc.tasks_send_median_ns,
      },
      validate_card_ns: {
        blood_native: bloodNativeCardNs,
        blood_wasm: Number(median(wasmCardRuns).toFixed(1)),
        node_js: Number(median(nodeCardRuns).toFixed(1)),
        python: pyInproc.validate_card_median_ns,
      },
    },
    stdio_500_frames_ms: stdioMedianMs,
  };

  fs.mkdirSync(path.join(__dirname, "results"), { recursive: true });
  fs.mkdirSync(path.join(ROOT, "docs", "assets"), { recursive: true });
  fs.writeFileSync(path.join(__dirname, "results", "latest.json"), JSON.stringify(results, null, 2) + "\n", "utf8");
  fs.writeFileSync(path.join(ROOT, "docs", "assets", "benchmarks.svg"), generateSvgChart(results), "utf8");

  console.log(JSON.stringify(results, null, 2));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
