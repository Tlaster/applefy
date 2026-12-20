import assert from "node:assert/strict";
import { createServer, type Server } from "node:http";
import { after, before, describe, it } from "node:test";
import { startApplefyProxy, type RunningApplefyProxy } from "../src/index.ts";

describe("applefy local transparent HTTP proxy", () => {
  let upstreamServer: Server;
  let upstreamUrl = "";
  let proxy: RunningApplefyProxy;
  const receivedRequests: Array<{
    method?: string;
    url?: string;
    auth?: string;
    body?: unknown;
  }> = [];

  before(async () => {
    upstreamServer = createServer((req, res) => {
      const chunks: Buffer[] = [];
      req.on("data", (c: Buffer) => chunks.push(c));
      req.on("end", () => {
        const raw = Buffer.concat(chunks).toString("utf8");
        let parsedBody: unknown;
        try {
          parsedBody = raw ? JSON.parse(raw) : undefined;
        } catch {
          parsedBody = raw;
        }
        receivedRequests.push({
          method: req.method,
          url: req.url,
          auth: req.headers.authorization,
          body: parsedBody,
        });

        if (req.method === "GET" && req.url === "/v1/models") {
          res.writeHead(200, { "content-type": "application/json" });
          res.end(
            JSON.stringify({
              object: "list",
              data: [
                { id: "gpt-6.3-astra", object: "model", name: "GPT-6.3 Astra" },
                { id: "gpt-6.2-sol", object: "model", name: "GPT-6.2 Sol" },
                { id: "grok-4.7", object: "model", name: "Grok 4.7" },
              ],
            }),
          );
          return;
        }

        if (req.method === "POST" && req.url === "/v1/responses") {
          const bodyObj = parsedBody as { model?: string; stream?: boolean };
          if (bodyObj?.stream) {
            res.writeHead(200, {
              "content-type": "text/event-stream",
              "cache-control": "no-cache",
            });
            res.write(`data: ${JSON.stringify({ type: "response.created", model: bodyObj.model })}\n\n`);
            res.end(`data: [DONE]\n\n`);
            return;
          }

          res.writeHead(200, { "content-type": "application/json" });
          res.end(JSON.stringify({ ok: true, upstreamModel: bodyObj?.model }));
          return;
        }

        if (req.method === "POST" && req.url?.startsWith("/v1beta/models/")) {
          res.writeHead(200, { "content-type": "application/json" });
          res.end(JSON.stringify({ pathSeenByUpstream: req.url }));
          return;
        }

        res.writeHead(404);
        res.end();
      });
    });

    await new Promise<void>((resolve) =>
      upstreamServer.listen(0, "127.0.0.1", () => resolve()),
    );
    const addr = upstreamServer.address();
    const port = typeof addr === "object" && addr ? addr.port : 0;
    upstreamUrl = `http://127.0.0.1:${port}`;

    proxy = await startApplefyProxy({
      target: upstreamUrl,
      port: 0,
      host: "127.0.0.1",
    });
  });

  after(async () => {
    await proxy?.close();
    await new Promise<void>((resolve) =>
      upstreamServer?.close(() => resolve()),
    );
  });

  it("translates pre-seeded Apple model slugs on first POST even before /v1/models is fetched", async () => {
    const resp = await fetch(`${proxy.url}/v1/responses`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: "Bearer sk-test-123",
      },
      body: JSON.stringify({
        model: "gpt-6.3-pro-max",
        input: "Hello",
      }),
    });

    assert.equal(resp.status, 200);
    const data = (await resp.json()) as { ok: boolean; upstreamModel: string };
    assert.equal(data.upstreamModel, "gpt-6.3-astra");
    assert.equal(receivedRequests.at(-1)?.auth, "Bearer sk-test-123");
  });

  it("rewrites /v1/models to Apple slugs and display names while leaving non-tier models intact", async () => {
    const resp = await fetch(`${proxy.url}/v1/models`);
    assert.equal(resp.status, 200);
    const json = (await resp.json()) as {
      data: Array<{
        id: string;
        name: string;
        applefy_upstream_id?: string;
      }>;
    };

    assert.equal(json.data[0]?.id, "gpt-6.3-pro-max");
    assert.equal(json.data[0]?.name, "GPT 6.3 Pro Max");
    assert.equal(json.data[0]?.applefy_upstream_id, "gpt-6.3-astra");

    assert.equal(json.data[1]?.id, "gpt-6.2-pro");
    assert.equal(json.data[1]?.name, "GPT 6.2 Pro");

    assert.equal(json.data[2]?.id, "grok-4.7");
    assert.equal(json.data[2]?.name, "Grok 4.7");
  });

  it("streams SSE responses transparently and rewrites Gemini path-based model IDs", async () => {
    const sseResp = await fetch(`${proxy.url}/v1/responses`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        model: "gpt-6.2-pro",
        stream: true,
      }),
    });
    assert.equal(sseResp.status, 200);
    const sseText = await sseResp.text();
    assert.ok(sseText.includes('"model":"gpt-6.2-sol"'));
    assert.ok(sseText.includes("data: [DONE]"));

    const geminiResp = await fetch(
      `${proxy.url}/v1beta/models/gemini-4-pro-max:streamGenerateContent?alt=sse`,
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ contents: [] }),
      },
    );
    assert.equal(geminiResp.status, 200);
    const geminiJson = (await geminiResp.json()) as {
      pathSeenByUpstream: string;
    };
    assert.equal(
      geminiJson.pathSeenByUpstream,
      "/v1beta/models/gemini-4-carbon:streamGenerateContent?alt=sse",
    );
  });
});
