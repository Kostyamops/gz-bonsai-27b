import json
import sys

for line in sys.stdin:
    request = json.loads(line)
    if "id" not in request:
        continue
    method = request.get("method")
    if method == "initialize":
        result = {"protocolVersion": request["params"]["protocolVersion"],
                  "capabilities": {"tools": {}}, "serverInfo": {"name": "fixture", "version": "1"}}
    elif method == "tools/list":
        if request.get("params", {}).get("cursor"):
            result = {"tools": [{"name": "second", "inputSchema": {"type": "object"}}]}
        else:
            result = {"tools": [{"name": "read", "inputSchema": {"type": "object",
                      "properties": {"n": {"type": "integer"}}, "required": ["n"]}}],
                      "nextCursor": "page2"}
    elif method == "tools/call":
        result = {"content": [{"type": "text", "text": "ok"}]}
    else:
        result = {}
    print(json.dumps({"jsonrpc": "2.0", "id": request["id"], "result": result}), flush=True)
