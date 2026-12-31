#!/usr/bin/env python3
"""Fair Python 3 Agent2Agent (A2A) JSON-RPC 2.0 + Agent Card Validator peer."""
import json
import sys
import time

TERMINAL_STATES = {"completed", "failed", "canceled"}
LEGAL_TRANSITIONS = {
    "submitted": {"working", "input-required", "completed", "failed", "canceled"},
    "working": {"working", "input-required", "completed", "failed", "canceled"},
    "input-required": {"working", "completed", "failed", "canceled"},
}


def is_valid_http_url(url):
    if not isinstance(url, str):
        return False
    trimmed = url.strip()
    if not trimmed or len(trimmed) != len(url):
        return False
    if trimmed.startswith("https://"):
        rest = trimmed[8:]
    elif trimmed.startswith("http://"):
        rest = trimmed[7:]
    else:
        return False
    if not rest:
        return False
    if any(ord(c) <= 32 or ord(c) == 127 for c in trimmed):
        return False
    host = rest.split("/")[0].split("?")[0].split("#")[0]
    if not host or host.startswith(".") or host.startswith(":"):
        return False
    return True


def is_valid_mime(mime):
    if not isinstance(mime, str):
        return False
    trimmed = mime.strip()
    if not trimmed or len(trimmed) != len(mime):
        return False
    parts = trimmed.split("/")
    if len(parts) != 2 or not parts[0] or not parts[1]:
        return False
    return not any(ord(c) <= 32 or ord(c) == 127 for c in trimmed)


def is_valid_card_mode(mode):
    if not isinstance(mode, str):
        return False
    trimmed = mode.strip()
    if not trimmed or len(trimmed) != len(mode):
        return False
    if trimmed.lower() in ("text", "file", "data"):
        return True
    return is_valid_mime(mode)


def is_supported_content_type(mime):
    if not isinstance(mime, str):
        return False
    lower = mime.lower()
    if lower in ("text", "data"):
        return True
    if not is_valid_mime(mime):
        return False
    return (
        lower.startswith("text/")
        or lower in ("application/json", "application/pdf", "application/octet-stream", "image/png", "image/jpeg")
    )


def validate_agent_card_json(raw_text):
    errors = []
    try:
        obj = json.loads(raw_text)
    except Exception as exc:
        return {
            "valid": False,
            "agentName": "",
            "skillCount": 0,
            "errorCount": 1,
            "errors": [{"path": "$", "code": "PARSE_ERROR", "message": f"Invalid JSON: {exc}"}],
        }
    if not isinstance(obj, dict):
        return {
            "valid": False,
            "agentName": "",
            "skillCount": 0,
            "errorCount": 1,
            "errors": [{"path": "$", "code": "INVALID_TYPE", "message": "Agent Card root must be a JSON object"}],
        }

    for field in ("name", "version"):
        if field not in obj:
            errors.append({"path": field, "code": "MISSING_FIELD", "message": f"Missing '{field}'"})
        elif not isinstance(obj[field], str):
            errors.append({"path": field, "code": "INVALID_TYPE", "message": f"'{field}' must be string"})
        elif not obj[field].strip():
            errors.append({"path": field, "code": "REQUIRED_FIELD", "message": f"'{field}' must be non-empty"})
    if "description" in obj and obj["description"] is not None and not isinstance(obj["description"], str):
        errors.append({"path": "description", "code": "INVALID_TYPE", "message": "'description' must be string"})

    if "url" not in obj:
        errors.append({"path": "url", "code": "MISSING_FIELD", "message": "Missing 'url'"})
    elif not is_valid_http_url(obj["url"]):
        errors.append({"path": "url", "code": "INVALID_URL", "message": "Invalid HTTP(S) URL"})

    caps = obj.get("capabilities")
    if not isinstance(caps, dict):
        errors.append({"path": "capabilities", "code": "MISSING_FIELD", "message": "Missing capabilities"})
    else:
        for k in ("streaming", "pushNotifications", "stateTransitionHistory"):
            if k in caps and not isinstance(caps[k], bool):
                errors.append({"path": f"capabilities.{k}", "code": "INVALID_TYPE", "message": f"capabilities.{k} must be bool"})

    for field in ("defaultInputModes", "defaultOutputModes"):
        if field not in obj:
            continue
        arr = obj.get(field)
        if not isinstance(arr, list):
            errors.append({"path": field, "code": "INVALID_TYPE", "message": f"'{field}' must be list"})
        else:
            for idx, m in enumerate(arr):
                if not is_valid_card_mode(m):
                    errors.append({"path": f"{field}[{idx}]", "code": "INVALID_MIME", "message": "Invalid mode"})

    skills = obj.get("skills")
    if not isinstance(skills, list):
        errors.append({"path": "skills", "code": "INVALID_TYPE", "message": "'skills' must be list"})
    elif len(skills) == 0:
        errors.append({"path": "skills", "code": "EMPTY_ARRAY", "message": "'skills' must be non-empty"})
    else:
        seen = set()
        for i, sk in enumerate(skills):
            if not isinstance(sk, dict):
                errors.append({"path": f"skills[{i}]", "code": "INVALID_TYPE", "message": "skill must be object"})
                continue
            sid = sk.get("id", "").strip() if isinstance(sk.get("id"), str) else ""
            if not sid:
                errors.append({"path": f"skills[{i}].id", "code": "REQUIRED_FIELD", "message": "empty id"})
            elif sid in seen:
                errors.append({"path": f"skills[{i}].id", "code": "DUPLICATE_SKILL_ID", "message": f"duplicate id {sid}"})
            else:
                seen.add(sid)
            if not isinstance(sk.get("name"), str) or not sk["name"].strip():
                errors.append({"path": f"skills[{i}].name", "code": "REQUIRED_FIELD", "message": "empty name"})
            if "description" in sk and sk["description"] is not None and not isinstance(sk["description"], str):
                errors.append({"path": f"skills[{i}].description", "code": "INVALID_TYPE", "message": "description must be str"})
            if "tags" in sk:
                tags = sk.get("tags")
                if not isinstance(tags, list):
                    errors.append({"path": f"skills[{i}].tags", "code": "INVALID_TYPE", "message": "tags must be list"})
                else:
                    for ti, t in enumerate(tags):
                        if not isinstance(t, str) or not t.strip():
                            errors.append({"path": f"skills[{i}].tags[{ti}]", "code": "REQUIRED_FIELD", "message": "empty tag"})

    if "authentication" in obj and obj["authentication"] is not None:
        auth = obj.get("authentication")
        if not isinstance(auth, dict):
            errors.append({"path": "authentication", "code": "INVALID_TYPE", "message": "authentication must be object"})
        else:
            schemes = auth.get("schemes")
            if not isinstance(schemes, list) or len(schemes) == 0:
                errors.append({"path": "authentication.schemes", "code": "EMPTY_ARRAY", "message": "empty schemes"})
            else:
                for idx, s in enumerate(schemes):
                    if not isinstance(s, str) or not s.strip():
                        errors.append({"path": f"authentication.schemes[{idx}]", "code": "REQUIRED_FIELD", "message": "empty scheme"})

    return {
        "valid": len(errors) == 0,
        "agentName": obj.get("name", "") if isinstance(obj.get("name"), str) else "",
        "skillCount": len(skills) if isinstance(skills, list) else 0,
        "errorCount": len(errors),
        "errors": errors,
    }


class A2aEngine:
    def __init__(self, allow_push=False, streaming=True):
        self.allow_push = allow_push
        self.streaming = streaming
        self.tasks = {}
        self.push_configs = {}

    def _err(self, req_id, code, message):
        return json.dumps({"jsonrpc": "2.0", "id": req_id, "error": {"code": code, "message": message}}, separators=(",", ":")) + "\n"

    def _transition(self, task, to, ts, reason, msg=None):
        frm = task["status"]["state"]
        if frm in TERMINAL_STATES or to not in LEGAL_TRANSITIONS.get(frm, set()):
            raise ValueError(f"Illegal state transition: {frm} -> {to}")
        task["transitions"].append({"from": frm, "to": to, "timestamp": ts, "reason": reason})
        st = {"state": to, "timestamp": ts}
        if msg is not None:
            st["message"] = msg
        task["status"] = st

    def _handle_send(self, params):
        if not isinstance(params, dict):
            return None, (-32602, "params must be an object")
        tid = params.get("id")
        if not isinstance(tid, str) or not tid.strip():
            return None, (-32602, "tasks/send requires non-empty string 'id'")
        session_id = params.get("sessionId") if isinstance(params.get("sessionId"), str) else "sess-default"
        accepted = params.get("acceptedOutputModes")
        if isinstance(accepted, list) and accepted:
            if not any(is_supported_content_type(m) for m in accepted):
                return None, (-32005, f"Unsupported content type: {accepted[0]}")
        msg = params.get("message")
        if not isinstance(msg, dict) or msg.get("role") not in ("user", "agent") or not isinstance(msg.get("parts"), list) or not msg["parts"]:
            return None, (-32602, "Invalid message")
        for p in msg["parts"]:
            if not isinstance(p, dict):
                return None, (-32602, "Invalid part")
            pt = p.get("type")
            if pt == "file":
                mime = (p.get("file") or {}).get("mimeType", "application/octet-stream")
                if not is_supported_content_type(mime):
                    return None, (-32005, f"Unsupported content type: {mime}")
            elif pt not in ("text", "data"):
                return None, (-32005, f"Unsupported content type: {pt}")

        target = (params.get("metadata") or {}).get("targetState", "completed")
        task = self.tasks.get(tid)
        try:
            if task is not None:
                task["history"].append(msg)
                self._transition(task, "working", "2026-12-31T00:00:01Z", "resumed by tasks/send", msg)
            else:
                task = {
                    "id": tid,
                    "sessionId": session_id,
                    "status": {"state": "submitted", "message": msg, "timestamp": "2026-12-31T00:00:00Z"},
                    "history": [msg],
                    "artifacts": [],
                    "transitions": [],
                }
                self._transition(task, "working", "2026-12-31T00:00:01Z", "accepted by python-a2a peer")

            first_text = next((p.get("text", "") for p in msg["parts"] if p.get("type") == "text"), "")
            art = {
                "name": "task-result",
                "description": "Structured A2A task artifact produced by python-a2a peer",
                "index": len(task["artifacts"]),
                "parts": [
                    {"type": "text", "text": f"Processed: {first_text}" if first_text else f"Processed task {tid}"},
                    *[p for p in msg["parts"] if p.get("type") != "text"],
                    {"type": "data", "data": {"protocol": "a2a", "sdk": "python-a2a-peer", "inputParts": len(msg["parts"])}},
                ],
                "append": False,
                "lastChunk": True,
            }
            if target == "completed":
                reply = {"role": "agent", "parts": [{"type": "text", "text": f"Completed task {tid}"}]}
                task["history"].append(reply)
                task["artifacts"].append(art)
                self._transition(task, "completed", "2026-12-31T00:00:02Z", "artifact generated and task finalized", reply)
            elif target != "working":
                self._transition(task, target, "2026-12-31T00:00:02Z", f"targetState {target}")
        except ValueError as exc:
            return None, (-32602, str(exc))

        self.tasks[tid] = task
        return (task, art), None

    def dispatch_line(self, line):
        trimmed = line.strip()
        if not trimmed:
            return ""
        try:
            req = json.loads(trimmed)
        except Exception:
            return self._err(None, -32700, "Parse error: invalid JSON")
        if not isinstance(req, dict):
            return self._err(None, -32600, "Invalid Request")
        has_id = "id" in req
        req_id = req.get("id")
        if req.get("jsonrpc") != "2.0" or not isinstance(req.get("method"), str) or not req["method"]:
            return self._err(req_id, -32600, "Invalid Request")
        if not has_id:
            return ""

        method = req["method"]
        params = req.get("params")
        if method == "agent/card":
            return json.dumps({
                "jsonrpc": "2.0",
                "id": req_id,
                "result": {
                    "name": "python-a2a-peer",
                    "description": "Python A2A peer for benchmarking",
                    "url": "https://agents.example.org/a2a",
                    "version": "0.9.0",
                    "capabilities": {"streaming": self.streaming, "pushNotifications": self.allow_push, "stateTransitionHistory": True},
                    "defaultInputModes": ["text/plain", "application/json"],
                    "defaultOutputModes": ["text/plain", "application/json"],
                    "skills": [{"id": "task-echo", "name": "Task Echo", "description": "Echo task", "tags": ["a2a"]}],
                    "authentication": {"schemes": ["Bearer"]},
                },
            }, separators=(",", ":")) + "\n"

        if method == "tasks/send":
            res, err = self._handle_send(params)
            if err:
                return self._err(req_id, err[0], err[1])
            return json.dumps({"jsonrpc": "2.0", "id": req_id, "result": res[0]}, separators=(",", ":")) + "\n"

        if method == "tasks/sendSubscribe":
            if not self.streaming:
                return self._err(req_id, -32004, "Streaming disabled")
            res, err = self._handle_send(params)
            if err:
                return self._err(req_id, err[0], err[1])
            task, art = res
            chunks = [
                f"event: status\ndata: {json.dumps({'jsonrpc': '2.0', 'id': req_id, 'result': {'id': task['id'], 'status': {'state': 'submitted', 'timestamp': '2026-12-31T00:00:00Z'}, 'final': False}}, separators=(',', ':'))}\n\n",
                f"event: status\ndata: {json.dumps({'jsonrpc': '2.0', 'id': req_id, 'result': {'id': task['id'], 'status': {'state': 'working', 'timestamp': '2026-12-31T00:00:01Z'}, 'final': False}}, separators=(',', ':'))}\n\n",
            ]
            if task["status"]["state"] == "completed":
                chunks.append(f"event: artifact\ndata: {json.dumps({'jsonrpc': '2.0', 'id': req_id, 'result': {'id': task['id'], 'artifact': art}}, separators=(',', ':'))}\n\n")
            chunks.append(f"event: status\ndata: {json.dumps({'jsonrpc': '2.0', 'id': req_id, 'result': {'id': task['id'], 'status': {'state': task['status']['state'], 'timestamp': task['status']['timestamp']}, 'final': True}}, separators=(',', ':'))}\n\n")
            return "".join(chunks)

        if method == "tasks/get":
            tid = (params or {}).get("id")
            task = self.tasks.get(tid)
            if task is None:
                return self._err(req_id, -32001, f"Task not found: {tid}")
            hlen = (params or {}).get("historyLength")
            out = dict(task)
            if isinstance(hlen, int):
                out["history"] = task["history"][-hlen:] if hlen > 0 else []
            return json.dumps({"jsonrpc": "2.0", "id": req_id, "result": out}, separators=(",", ":")) + "\n"

        if method == "tasks/cancel":
            tid = (params or {}).get("id")
            task = self.tasks.get(tid)
            if task is None:
                return self._err(req_id, -32001, f"Task not found: {tid}")
            if task["status"]["state"] in TERMINAL_STATES:
                return self._err(req_id, -32002, f"Task '{tid}' cannot be canceled")
            self._transition(task, "canceled", "2026-12-31T00:00:03Z", "canceled by client request")
            return json.dumps({"jsonrpc": "2.0", "id": req_id, "result": task}, separators=(",", ":")) + "\n"

        if method == "tasks/pushNotification/set":
            tid = (params or {}).get("id")
            cfg = (params or {}).get("pushNotificationConfig")
            if not isinstance(cfg, dict) or not is_valid_http_url(cfg.get("url")):
                return self._err(req_id, -32602, "Invalid pushNotificationConfig.url")
            if tid not in self.tasks:
                return self._err(req_id, -32001, f"Task not found: {tid}")
            if not self.allow_push:
                return self._err(req_id, -32003, "PushNotificationNotSupported")
            self.push_configs[tid] = cfg
            return json.dumps({"jsonrpc": "2.0", "id": req_id, "result": {"id": tid, "pushNotificationConfig": cfg}}, separators=(",", ":")) + "\n"

        if method == "tasks/pushNotification/get":
            tid = (params or {}).get("id")
            if tid not in self.tasks:
                return self._err(req_id, -32001, f"Task not found: {tid}")
            if not self.allow_push:
                return self._err(req_id, -32003, "PushNotificationNotSupported")
            cfg = self.push_configs.get(tid)
            if cfg is None:
                return self._err(req_id, -32001, f"No push config for {tid}")
            return json.dumps({"jsonrpc": "2.0", "id": req_id, "result": {"id": tid, "pushNotificationConfig": cfg}}, separators=(",", ":")) + "\n"

        if method == "tasks/resubscribe":
            return self._err(req_id, -32004, "tasks/resubscribe is not supported")

        return self._err(req_id, -32601, f"Method not found: {method}")


def run_inproc_bench(iters, rounds):
    send_frame = json.dumps({
        "jsonrpc": "2.0",
        "id": 1,
        "method": "tasks/send",
        "params": {
            "id": "task-bench-1",
            "sessionId": "sess-bench",
            "message": {"role": "user", "parts": [{"type": "text", "text": "Benchmark A2A task dispatch"}]},
        },
    })
    card_json = json.dumps({
        "name": "blood-a2a-reference-agent",
        "description": "Pure-Blood v0.0.28 Agent2Agent (A2A) protocol runtime.",
        "url": "https://agents.example.org/a2a",
        "version": "0.9.0",
        "capabilities": {"streaming": True, "pushNotifications": True, "stateTransitionHistory": True},
        "defaultInputModes": ["text/plain", "application/json"],
        "defaultOutputModes": ["text/plain", "application/json"],
        "skills": [
            {"id": "task-echo", "name": "Task Echo", "description": "Echo task", "tags": ["a2a", "protocol", "blood"]},
            {"id": "card-audit", "name": "Card Audit", "description": "Validate card", "tags": ["validation", "schema"]},
        ],
        "authentication": {"schemes": ["Bearer", "ApiKey"]},
    })

    # Warmup
    for _ in range(200):
        eng = A2aEngine(allow_push=True)
        eng.dispatch_line(send_frame)
        json.dumps(validate_agent_card_json(card_json))

    send_ns = []
    card_ns = []
    for _ in range(rounds):
        t0 = time.perf_counter_ns()
        for _ in range(iters):
            eng = A2aEngine(allow_push=True)
            eng.dispatch_line(send_frame)
        t1 = time.perf_counter_ns()
        send_ns.append((t1 - t0) / iters)

        t2 = time.perf_counter_ns()
        for _ in range(iters):
            json.dumps(validate_agent_card_json(card_json))
        t3 = time.perf_counter_ns()
        card_ns.append((t3 - t2) / iters)

    send_ns.sort()
    card_ns.sort()
    print(json.dumps({
        "tasks_send_median_ns": round(send_ns[len(send_ns) // 2], 1),
        "validate_card_median_ns": round(card_ns[len(card_ns) // 2], 1),
    }))


if __name__ == "__main__":
    if "--bench-inproc" in sys.argv:
        idx = sys.argv.index("--bench-inproc")
        iters = int(sys.argv[idx + 1]) if idx + 1 < len(sys.argv) else 2000
        rounds = int(sys.argv[idx + 2]) if idx + 2 < len(sys.argv) else 5
        run_inproc_bench(iters, rounds)
        sys.exit(0)

    allow_push = "--allow-push" in sys.argv
    engine = A2aEngine(allow_push=allow_push)
    out_write = sys.stdout.write
    out_flush = sys.stdout.flush
    for line in sys.stdin:
        reply = engine.dispatch_line(line)
        if reply:
            out_write(reply)
            out_flush()
