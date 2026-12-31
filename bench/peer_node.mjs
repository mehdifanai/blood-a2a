#!/usr/bin/env node
/**
 * Fair Node.js Agent2Agent (A2A) JSON-RPC 2.0 + Agent Card Validator peer.
 * Implements the exact same schema rules, state machine, error codes, and
 * capability gating as blood-a2a for apples-to-apples benchmarking.
 */
import readline from "node:readline";

const TERMINAL_STATES = new Set(["completed", "failed", "canceled"]);
const LEGAL_TRANSITIONS = {
  submitted: new Set(["working", "input-required", "completed", "failed", "canceled"]),
  working: new Set(["working", "input-required", "completed", "failed", "canceled"]),
  "input-required": new Set(["working", "completed", "failed", "canceled"]),
};

export function isValidHttpUrl(url) {
  if (typeof url !== "string") return false;
  const trimmed = url.trim();
  if (!trimmed || trimmed.length !== url.length) return false;
  if (!trimmed.startsWith("https://") && !trimmed.startsWith("http://")) return false;
  if (/[\x00-\x20\x7f]/.test(trimmed)) return false;
  const rest = trimmed.startsWith("https://") ? trimmed.slice(8) : trimmed.slice(7);
  if (!rest) return false;
  const host = rest.split(/[/?#]/)[0];
  if (!host || host.startsWith(".") || host.startsWith(":")) return false;
  return true;
}

export function isValidMimeType(mime) {
  if (typeof mime !== "string") return false;
  const trimmed = mime.trim();
  if (!trimmed || trimmed.length !== mime.length) return false;
  const parts = trimmed.split("/");
  if (parts.length !== 2 || !parts[0] || !parts[1]) return false;
  return !/[\x00-\x20\x7f]/.test(trimmed);
}

export function isValidCardMode(mode) {
  if (typeof mode !== "string") return false;
  const trimmed = mode.trim();
  if (!trimmed || trimmed.length !== mode.length) return false;
  const lower = trimmed.toLowerCase();
  if (lower === "text" || lower === "file" || lower === "data") return true;
  return isValidMimeType(mode);
}

export function isSupportedContentType(mime) {
  if (typeof mime !== "string") return false;
  const lower = mime.toLowerCase();
  if (lower === "text" || lower === "data") return true;
  if (!isValidMimeType(mime)) return false;
  return (
    lower.startsWith("text/") ||
    lower === "application/json" ||
    lower === "application/pdf" ||
    lower === "application/octet-stream" ||
    lower === "image/png" ||
    lower === "image/jpeg"
  );
}

export function validateAgentCardJson(rawText) {
  const errors = [];
  let obj;
  try {
    obj = JSON.parse(rawText);
  } catch (err) {
    return {
      valid: false,
      agentName: "",
      skillCount: 0,
      errorCount: 1,
      errors: [{ path: "$", code: "PARSE_ERROR", message: `Invalid JSON: ${err.message}` }],
    };
  }
  if (!obj || typeof obj !== "object" || Array.isArray(obj)) {
    return {
      valid: false,
      agentName: "",
      skillCount: 0,
      errorCount: 1,
      errors: [{ path: "$", code: "INVALID_TYPE", message: "Agent Card root must be a JSON object" }],
    };
  }

  for (const field of ["name", "version"]) {
    if (!(field in obj)) {
      errors.push({ path: field, code: "MISSING_FIELD", message: `Missing required field '${field}'` });
    } else if (typeof obj[field] !== "string") {
      errors.push({ path: field, code: "INVALID_TYPE", message: `Field '${field}' must be a string` });
    } else if (!obj[field].trim()) {
      errors.push({ path: field, code: "REQUIRED_FIELD", message: `Field '${field}' must be non-empty` });
    }
  }
  if ("description" in obj && obj.description !== null && typeof obj.description !== "string") {
    errors.push({ path: "description", code: "INVALID_TYPE", message: "Field 'description' must be a string" });
  }

  if (!("url" in obj)) {
    errors.push({ path: "url", code: "MISSING_FIELD", message: "Missing required field 'url'" });
  } else if (typeof obj.url !== "string" || !isValidHttpUrl(obj.url)) {
    errors.push({ path: "url", code: "INVALID_URL", message: "Agent URL must use http:// or https:// with a valid host" });
  }

  if (!obj.capabilities || typeof obj.capabilities !== "object" || Array.isArray(obj.capabilities)) {
    errors.push({ path: "capabilities", code: "MISSING_FIELD", message: "Missing required object 'capabilities'" });
  } else {
    for (const k of ["streaming", "pushNotifications", "stateTransitionHistory"]) {
      if (k in obj.capabilities && typeof obj.capabilities[k] !== "boolean") {
        errors.push({ path: `capabilities.${k}`, code: "INVALID_TYPE", message: `capabilities.${k} must be a boolean` });
      }
    }
  }

  for (const field of ["defaultInputModes", "defaultOutputModes"]) {
    if (!(field in obj)) continue;
    if (!Array.isArray(obj[field])) {
      errors.push({ path: field, code: "INVALID_TYPE", message: `'${field}' must be a JSON array` });
    } else {
      obj[field].forEach((m, i) => {
        if (!isValidCardMode(m)) {
          errors.push({ path: `${field}[${i}]`, code: "INVALID_MIME", message: `Invalid mode in ${field}` });
        }
      });
    }
  }

  const skills = Array.isArray(obj.skills) ? obj.skills : null;
  if (!skills) {
    errors.push({ path: "skills", code: "INVALID_TYPE", message: "'skills' must be a JSON array" });
  } else if (skills.length === 0) {
    errors.push({ path: "skills", code: "EMPTY_ARRAY", message: "Agent card must declare at least one skill" });
  } else {
    const seen = new Set();
    skills.forEach((sk, i) => {
      if (!sk || typeof sk !== "object" || Array.isArray(sk)) {
        errors.push({ path: `skills[${i}]`, code: "INVALID_TYPE", message: `skills[${i}] must be a JSON object` });
        return;
      }
      const sid = typeof sk.id === "string" ? sk.id.trim() : "";
      if (!sid) {
        errors.push({ path: `skills[${i}].id`, code: "REQUIRED_FIELD", message: "Skill id must be non-empty" });
      } else if (seen.has(sid)) {
        errors.push({ path: `skills[${i}].id`, code: "DUPLICATE_SKILL_ID", message: `Duplicate skill id '${sid}'` });
      } else {
        seen.add(sid);
      }
      if (typeof sk.name !== "string" || !sk.name.trim()) {
        errors.push({ path: `skills[${i}].name`, code: "REQUIRED_FIELD", message: "Skill name must be non-empty" });
      }
      if ("description" in sk && sk.description !== null && typeof sk.description !== "string") {
        errors.push({ path: `skills[${i}].description`, code: "INVALID_TYPE", message: "Skill description must be a string" });
      }
      if ("tags" in sk) {
        if (!Array.isArray(sk.tags)) {
          errors.push({ path: `skills[${i}].tags`, code: "INVALID_TYPE", message: "Skill tags must be an array" });
        } else {
          sk.tags.forEach((t, ti) => {
            if (typeof t !== "string" || !t.trim()) {
              errors.push({ path: `skills[${i}].tags[${ti}]`, code: "REQUIRED_FIELD", message: "Skill tag must not be empty" });
            }
          });
        }
      }
    });
  }

  if ("authentication" in obj && obj.authentication !== null) {
    if (typeof obj.authentication !== "object" || Array.isArray(obj.authentication)) {
      errors.push({ path: "authentication", code: "INVALID_TYPE", message: "'authentication' must be a JSON object" });
    } else if (!Array.isArray(obj.authentication.schemes) || obj.authentication.schemes.length === 0) {
      errors.push({ path: "authentication.schemes", code: "EMPTY_ARRAY", message: "authentication.schemes must contain at least one scheme" });
    } else {
      obj.authentication.schemes.forEach((s, i) => {
        if (typeof s !== "string" || !s.trim()) {
          errors.push({ path: `authentication.schemes[${i}]`, code: "REQUIRED_FIELD", message: "Authentication scheme must be non-empty" });
        }
      });
    }
  }

  return {
    valid: errors.length === 0,
    agentName: typeof obj.name === "string" ? obj.name : "",
    skillCount: skills ? skills.length : 0,
    errorCount: errors.length,
    errors,
  };
}

export function createA2aEngine({ allowPush = false, streaming = true } = {}) {
  const tasks = new Map();
  const pushConfigs = new Map();

  function rpcErr(id, code, message) {
    return JSON.stringify({ jsonrpc: "2.0", id, error: { code, message } }) + "\n";
  }

  function transition(task, to, timestamp, reason, message = undefined) {
    const from = task.status.state;
    if (TERMINAL_STATES.has(from) || !LEGAL_TRANSITIONS[from]?.has(to)) {
      const e = new Error(`Illegal state transition: ${from} -> ${to}`);
      e.rpcCode = -32602;
      throw e;
    }
    task.transitions.push({ from, to, timestamp, reason });
    task.status = message ? { state: to, message, timestamp } : { state: to, timestamp };
  }

  function handleSend(params) {
    if (!params || typeof params !== "object") {
      const e = new Error("params must be an object");
      e.rpcCode = -32602;
      throw e;
    }
    const id = params.id;
    if (typeof id !== "string" || !id.trim()) {
      const e = new Error("tasks/send requires non-empty string 'id'");
      e.rpcCode = -32602;
      throw e;
    }
    const sessionId = typeof params.sessionId === "string" ? params.sessionId : "sess-default";
    if (Array.isArray(params.acceptedOutputModes) && params.acceptedOutputModes.length > 0) {
      if (!params.acceptedOutputModes.some(isSupportedContentType)) {
        const e = new Error(`Unsupported content type: ${params.acceptedOutputModes[0]}`);
        e.rpcCode = -32005;
        throw e;
      }
    }
    const msg = params.message;
    if (!msg || typeof msg !== "object" || (msg.role !== "user" && msg.role !== "agent") || !Array.isArray(msg.parts) || msg.parts.length === 0) {
      const e = new Error("Invalid message object");
      e.rpcCode = -32602;
      throw e;
    }
    for (const p of msg.parts) {
      if (p.type === "file") {
        const mime = p.file?.mimeType || "application/octet-stream";
        if (!isSupportedContentType(mime)) {
          const e = new Error(`Unsupported content type: ${mime}`);
          e.rpcCode = -32005;
          throw e;
        }
      } else if (p.type !== "text" && p.type !== "data") {
        const e = new Error(`Unsupported content type: ${p.type}`);
        e.rpcCode = -32005;
        throw e;
      }
    }

    const targetState = params.metadata?.targetState || "completed";
    let task = tasks.get(id);
    if (task) {
      task.history.push(msg);
      transition(task, "working", "2026-12-31T00:00:01Z", "resumed by tasks/send", msg);
    } else {
      task = {
        id,
        sessionId,
        status: { state: "submitted", message: msg, timestamp: "2026-12-31T00:00:00Z" },
        history: [msg],
        artifacts: [],
        transitions: [],
      };
      transition(task, "working", "2026-12-31T00:00:01Z", "accepted by node-a2a peer");
    }

    const firstText = msg.parts.find((p) => p.type === "text")?.text || "";
    const art = {
      name: "task-result",
      description: "Structured A2A task artifact produced by node-a2a peer",
      index: task.artifacts.length,
      parts: [
        { type: "text", text: firstText ? `Processed: ${firstText}` : `Processed task ${id}` },
        ...msg.parts.filter((p) => p.type !== "text"),
        { type: "data", data: { protocol: "a2a", sdk: "node-a2a-peer", inputParts: msg.parts.length } },
      ],
      append: false,
      lastChunk: true,
    };

    if (targetState === "completed") {
      const reply = { role: "agent", parts: [{ type: "text", text: `Completed task ${id}` }] };
      task.history.push(reply);
      task.artifacts.push(art);
      transition(task, "completed", "2026-12-31T00:00:02Z", "artifact generated and task finalized", reply);
    } else if (targetState !== "working") {
      transition(task, targetState, "2026-12-31T00:00:02Z", `targetState ${targetState}`);
    }
    tasks.set(id, task);
    return { task, art };
  }

  return function dispatchLine(line) {
    const trimmed = line.trim();
    if (!trimmed) return "";
    let req;
    try {
      req = JSON.parse(trimmed);
    } catch {
      return rpcErr(null, -32700, "Parse error: invalid JSON");
    }
    if (!req || typeof req !== "object" || Array.isArray(req)) {
      return rpcErr(null, -32600, "Invalid Request");
    }
    const hasId = Object.prototype.hasOwnProperty.call(req, "id");
    const id = hasId ? req.id : null;
    if (req.jsonrpc !== "2.0" || typeof req.method !== "string" || !req.method) {
      return rpcErr(id, -32600, "Invalid Request");
    }
    if (!hasId) return "";

    if (req.method === "agent/card") {
      return JSON.stringify({
        jsonrpc: "2.0",
        id,
        result: {
          name: "node-a2a-peer",
          description: "Node.js A2A peer for benchmarking",
          url: "https://agents.example.org/a2a",
          version: "0.9.0",
          capabilities: { streaming, pushNotifications: allowPush, stateTransitionHistory: true },
          defaultInputModes: ["text/plain", "application/json"],
          defaultOutputModes: ["text/plain", "application/json"],
          skills: [{ id: "task-echo", name: "Task Echo", description: "Echo task", tags: ["a2a"] }],
          authentication: { schemes: ["Bearer"] },
        },
      }) + "\n";
    }

    if (req.method === "tasks/send") {
      try {
        const { task } = handleSend(req.params);
        return JSON.stringify({ jsonrpc: "2.0", id, result: task }) + "\n";
      } catch (e) {
        return rpcErr(id, e.rpcCode || -32602, e.message);
      }
    }

    if (req.method === "tasks/sendSubscribe") {
      if (!streaming) return rpcErr(id, -32004, "Streaming disabled");
      try {
        const { task, art } = handleSend(req.params);
        const s1 = `event: status\ndata: ${JSON.stringify({ jsonrpc: "2.0", id, result: { id: task.id, status: { state: "submitted", timestamp: "2026-12-31T00:00:00Z" }, final: false } })}\n\n`;
        const s2 = `event: status\ndata: ${JSON.stringify({ jsonrpc: "2.0", id, result: { id: task.id, status: { state: "working", timestamp: "2026-12-31T00:00:01Z" }, final: false } })}\n\n`;
        const s3 = task.status.state === "completed" ? `event: artifact\ndata: ${JSON.stringify({ jsonrpc: "2.0", id, result: { id: task.id, artifact: art } })}\n\n` : "";
        const s4 = `event: status\ndata: ${JSON.stringify({ jsonrpc: "2.0", id, result: { id: task.id, status: { state: task.status.state, timestamp: task.status.timestamp }, final: true } })}\n\n`;
        return s1 + s2 + s3 + s4;
      } catch (e) {
        return rpcErr(id, e.rpcCode || -32602, e.message);
      }
    }

    if (req.method === "tasks/get") {
      const tid = req.params?.id;
      const task = tasks.get(tid);
      if (!task) return rpcErr(id, -32001, `Task not found: ${tid}`);
      const hlen = req.params?.historyLength;
      const out = typeof hlen === "number" ? { ...task, history: task.history.slice(-hlen) } : task;
      return JSON.stringify({ jsonrpc: "2.0", id, result: out }) + "\n";
    }

    if (req.method === "tasks/cancel") {
      const tid = req.params?.id;
      const task = tasks.get(tid);
      if (!task) return rpcErr(id, -32001, `Task not found: ${tid}`);
      if (TERMINAL_STATES.has(task.status.state)) {
        return rpcErr(id, -32002, `Task '${tid}' cannot be canceled in terminal state '${task.status.state}'`);
      }
      transition(task, "canceled", "2026-12-31T00:00:03Z", "canceled by client request");
      return JSON.stringify({ jsonrpc: "2.0", id, result: task }) + "\n";
    }

    if (req.method === "tasks/pushNotification/set") {
      const tid = req.params?.id;
      const cfg = req.params?.pushNotificationConfig;
      if (!cfg || !isValidHttpUrl(cfg.url)) return rpcErr(id, -32602, "Invalid pushNotificationConfig.url");
      if (!tasks.has(tid)) return rpcErr(id, -32001, `Task not found: ${tid}`);
      if (!allowPush) return rpcErr(id, -32003, "PushNotificationNotSupported");
      pushConfigs.set(tid, cfg);
      return JSON.stringify({ jsonrpc: "2.0", id, result: { id: tid, pushNotificationConfig: cfg } }) + "\n";
    }

    if (req.method === "tasks/pushNotification/get") {
      const tid = req.params?.id;
      if (!tasks.has(tid)) return rpcErr(id, -32001, `Task not found: ${tid}`);
      if (!allowPush) return rpcErr(id, -32003, "PushNotificationNotSupported");
      const cfg = pushConfigs.get(tid);
      if (!cfg) return rpcErr(id, -32001, `No push config for ${tid}`);
      return JSON.stringify({ jsonrpc: "2.0", id, result: { id: tid, pushNotificationConfig: cfg } }) + "\n";
    }

    if (req.method === "tasks/resubscribe") {
      return rpcErr(id, -32004, "tasks/resubscribe is not supported");
    }

    return rpcErr(id, -32601, `Method not found: ${req.method}`);
  };
}

if (import.meta.url === `file://${process.argv[1].replace(/\\/g, "/")}` || process.argv[1]?.endsWith("peer_node.mjs")) {
  const allowPush = process.argv.includes("--allow-push");
  const dispatch = createA2aEngine({ allowPush });
  const rl = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });
  rl.on("line", (line) => {
    const out = dispatch(line);
    if (out) process.stdout.write(out);
  });
}
