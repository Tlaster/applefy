import {
  createServer,
  request as httpRequest,
  type IncomingMessage,
  type Server,
  type ServerResponse,
} from "node:http";
import { request as httpsRequest } from "node:https";
import {
  applefy,
  buildAppleSlugTable,
  matchAndApplefy,
  type ApplefyOptions,
  type ModelDescriptor,
  type SlugMappingEntry,
} from "./core/index.ts";
import { FALLBACK_PI_CATALOG } from "./pi.ts";

export interface ApplefyProxyOptions extends ApplefyOptions {
  /** Upstream API base URL, e.g. "https://api.openai.com" or "https://openrouter.ai/api" */
  target: string;
  /** Local port to listen on (`0` chooses an ephemeral available port) */
  port?: number;
  /** Local host interface to bind (`"127.0.0.1"` by default) */
  host?: string;
  /**
   * How `/v1/models` exposes models:
   * - "replace" (default): rewrites model `id` to the Apple slug (`gpt-6.3-pro-max`) and `name`/`display_name` to `"GPT 6.3 Pro Max"`
   * - "alias": emits Apple-slugged entries AND preserves original upstream entries alongside them
   */
  modelsMode?: "replace" | "alias";
  /** Additional static Apple-slug -> upstream-ID mappings */
  extraModelMap?: Record<string, string>;
}

export interface RunningApplefyProxy {
  server: Server;
  host: string;
  port: number;
  url: string;
  target: string;
  /** Resolve an incoming client model identifier (Apple slug, Apple display name, or upstream ID) to an upstream model ID */
  resolveUpstreamModel: (requestedModel: string) => string;
  close: () => Promise<void>;
}

function collectSeedDescriptors(): ModelDescriptor[] {
  const seen = new Set<string>();
  const out: ModelDescriptor[] = [];
  for (const m of FALLBACK_PI_CATALOG) {
    if (seen.has(m.id)) continue;
    seen.add(m.id);
    out.push({ id: m.id, name: m.name, provider: m.provider });
  }
  // Also include dot-versioned Claude aliases used on OpenRouter / Copilot
  const extras: ModelDescriptor[] = [
    { id: "claude-fable-5.2", name: "Claude Fable 5.2" },
    { id: "claude-fable-5.1", name: "Claude Fable 5.1" },
    { id: "claude-opus-5.5", name: "Claude Opus 5.5" },
    { id: "claude-sonnet-5.5", name: "Claude Sonnet 5.5" },
    { id: "claude-haiku-5.5", name: "Claude Haiku 5.5" },
    { id: "claude-opus-4.8", name: "Claude Opus 4.8" },
    { id: "claude-sonnet-4.6", name: "Claude Sonnet 4.6" },
    { id: "claude-haiku-4.5", name: "Claude Haiku 4.5" },
  ];
  for (const e of extras) {
    if (!e.id || seen.has(e.id)) continue;
    seen.add(e.id);
    out.push(e);
  }
  return out;
}

function readRequestBuffer(req: IncomingMessage): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    req.on("data", (chunk: Buffer | string) => {
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
    });
    req.on("end", () => resolve(Buffer.concat(chunks)));
    req.on("error", reject);
  });
}

function joinTargetUrl(targetBase: URL, incomingUrl: string): URL {
  const parsedIncoming = new URL(incomingUrl, "http://localhost");
  const basePath = targetBase.pathname.replace(/\/+$/, "");
  let reqPath = parsedIncoming.pathname;

  // Avoid doubling `/v1` when target already ends with `/v1` (e.g. target="https://api.openai.com/v1")
  if (basePath.endsWith("/v1") && (reqPath === "/v1" || reqPath.startsWith("/v1/"))) {
    reqPath = reqPath.slice(3) || "/";
  }

  const combined = new URL(targetBase.toString());
  combined.pathname = `${basePath}${reqPath.startsWith("/") ? reqPath : `/${reqPath}`}`;
  combined.search = parsedIncoming.search;
  return combined;
}

/**
 * Start a zero-dependency local transparent HTTP proxy that exposes iPhone model IDs/names on
 * `/v1/models` and transparently translates requests (Chat Completions, Responses, Anthropic Messages,
 * Gemini `:generateContent` / `:streamGenerateContent`, including SSE streaming) back to upstream IDs.
 */
export async function startApplefyProxy(
  options: ApplefyProxyOptions,
): Promise<RunningApplefyProxy> {
  const targetBase = new URL(options.target);
  const bindHost = options.host ?? "127.0.0.1";
  const bindPort = options.port ?? 11435;
  const modelsMode = options.modelsMode ?? "replace";

  // Pre-seed bidirectional lookup table so first-request calls (`codex -m gpt-6.3-pro-max`) work
  // even before the client ever queries `GET /v1/models`.
  const dynamicToUpstream = new Map<string, string>();
  const dynamicToApple = new Map<string, SlugMappingEntry>();

  const ingestDescriptors = (descriptors: ReadonlyArray<ModelDescriptor>) => {
    const table = buildAppleSlugTable(descriptors, options);
    for (const entry of table.entries) {
      dynamicToUpstream.set(entry.appleId, entry.upstreamId);
      dynamicToUpstream.set(entry.appleId.toLowerCase(), entry.upstreamId);
      dynamicToUpstream.set(entry.appleName.toLowerCase(), entry.upstreamId);
      dynamicToApple.set(entry.upstreamId, entry);
    }
  };

  ingestDescriptors(collectSeedDescriptors());

  if (options.extraModelMap) {
    for (const [k, v] of Object.entries(options.extraModelMap)) {
      dynamicToUpstream.set(k, v);
      dynamicToUpstream.set(k.toLowerCase(), v);
    }
  }

  const resolveUpstreamModel = (requested: string): string => {
    const trimmed = requested.trim();
    if (!trimmed) return requested;

    // Preserve OpenCode / proxy variant fragments like `gpt-6.3-pro-max#high` if any
    const hashIdx = trimmed.indexOf("#");
    const modelPart = hashIdx >= 0 ? trimmed.slice(0, hashIdx) : trimmed;
    const fragment = hashIdx >= 0 ? trimmed.slice(hashIdx) : "";

    const direct =
      dynamicToUpstream.get(modelPart) ??
      dynamicToUpstream.get(modelPart.toLowerCase());
    if (direct) return `${direct}${fragment}`;

    // If prefixed like `openai/gpt-6.3-pro-max` while table holds unprefixed `gpt-6.3-pro-max`
    const slashIdx = modelPart.lastIndexOf("/");
    if (slashIdx > 0) {
      const prefix = modelPart.slice(0, slashIdx);
      const bare = modelPart.slice(slashIdx + 1);
      const resolvedBare =
        dynamicToUpstream.get(bare) ?? dynamicToUpstream.get(bare.toLowerCase());
      if (resolvedBare) {
        return resolvedBare.includes("/")
          ? `${resolvedBare}${fragment}`
          : `${prefix}/${resolvedBare}${fragment}`;
      }
    }

    return requested;
  };

  const rewriteGeminiUrlPath = (pathname: string): string => {
    // Support `/v1beta/models/gemini-4-pro-max:streamGenerateContent` -> `gemini-4-carbon`
    return pathname.replace(
      /(\/models\/)([^/:]+)(:[a-zA-Z]+)?$/,
      (_full, prefix: string, modelSeg: string, action?: string) => {
        const mapped = resolveUpstreamModel(decodeURIComponent(modelSeg));
        return `${prefix}${mapped}${action ?? ""}`;
      },
    );
  };

  const transformModelsPayload = (rawBody: string): string => {
    try {
      const parsed = JSON.parse(rawBody) as Record<string, unknown>;

      // OpenAI / Anthropic `/v1/models` format: `{ data: [ { id, display_name?, name?, ... } ] }`
      if (Array.isArray(parsed.data)) {
        const descriptors: ModelDescriptor[] = [];
        for (const item of parsed.data) {
          if (item && typeof item === "object") {
            const rec = item as Record<string, unknown>;
            if (typeof rec.id === "string") {
              const name =
                typeof rec.display_name === "string"
                  ? rec.display_name
                  : typeof rec.name === "string"
                    ? rec.name
                    : undefined;
              descriptors.push({ id: rec.id, name });
            }
          }
        }
        ingestDescriptors(descriptors);

        const nextData: Record<string, unknown>[] = [];
        for (const item of parsed.data) {
          if (!item || typeof item !== "object") continue;
          const rec = item as Record<string, unknown>;
          if (typeof rec.id !== "string") {
            nextData.push(rec);
            continue;
          }
          const entry = dynamicToApple.get(rec.id);
          if (!entry) {
            nextData.push(rec);
            continue;
          }

          const appleRecord: Record<string, unknown> = {
            ...rec,
            id: entry.appleId,
            name: entry.appleName,
            applefy_upstream_id: entry.upstreamId,
          };
          if ("display_name" in rec || typeof rec.display_name === "string") {
            appleRecord.display_name = entry.appleName;
          }
          nextData.push(appleRecord);

          if (modelsMode === "alias" && entry.appleId !== entry.upstreamId) {
            nextData.push({
              ...rec,
              name: entry.appleName,
              ...(typeof rec.display_name === "string"
                ? { display_name: entry.appleName }
                : {}),
            });
          }
        }

        parsed.data = nextData;
        return JSON.stringify(parsed);
      }

      // Google Gemini `/v1beta/models` format: `{ models: [ { name: "models/gemini-4-carbon", displayName: "..." } ] }`
      if (Array.isArray(parsed.models)) {
        const descriptors: ModelDescriptor[] = [];
        for (const item of parsed.models) {
          if (item && typeof item === "object") {
            const rec = item as Record<string, unknown>;
            if (typeof rec.name === "string") {
              const bareId = rec.name.replace(/^models\//, "");
              const displayName =
                typeof rec.displayName === "string" ? rec.displayName : undefined;
              descriptors.push({ id: bareId, name: displayName, provider: "google" });
            }
          }
        }
        ingestDescriptors(descriptors);

        const nextModels: Record<string, unknown>[] = [];
        for (const item of parsed.models) {
          if (!item || typeof item !== "object") continue;
          const rec = item as Record<string, unknown>;
          if (typeof rec.name !== "string") {
            nextModels.push(rec);
            continue;
          }
          const bareId = rec.name.replace(/^models\//, "");
          const entry = dynamicToApple.get(bareId);
          if (!entry) {
            nextModels.push(rec);
            continue;
          }
          const match = matchAndApplefy({ id: bareId, name: entry.upstreamName }, options);
          nextModels.push({
            ...rec,
            name: `models/${entry.appleId}`,
            displayName: match?.name ?? applefy(bareId, options),
            applefyUpstreamName: rec.name,
          });
          if (modelsMode === "alias" && entry.appleId !== bareId) {
            nextModels.push({
              ...rec,
              displayName: match?.name ?? applefy(bareId, options),
            });
          }
        }
        parsed.models = nextModels;
        return JSON.stringify(parsed);
      }
    } catch {
      // Non-JSON or unrecognized payload: pass through untouched
    }
    return rawBody;
  };

  const server = createServer(async (req: IncomingMessage, res: ServerResponse) => {
    try {
      const incomingUrl = req.url ?? "/";

      // Health / mapping inspection endpoint
      if (req.method === "GET" && incomingUrl === "/_applefy/mappings") {
        const mappings = [...dynamicToApple.values()];
        const payload = JSON.stringify({ target: options.target, count: mappings.length, mappings }, null, 2);
        res.writeHead(200, {
          "content-type": "application/json; charset=utf-8",
          "content-length": Buffer.byteLength(payload),
        });
        res.end(payload);
        return;
      }

      const upstreamUrl = joinTargetUrl(targetBase, incomingUrl);
      upstreamUrl.pathname = rewriteGeminiUrlPath(upstreamUrl.pathname);

      let bodyBuffer = await readRequestBuffer(req);
      const contentType = String(req.headers["content-type"] ?? "");

      if (
        bodyBuffer.length > 0 &&
        (contentType.includes("application/json") || bodyBuffer[0] === 0x7b)
      ) {
        try {
          const json = JSON.parse(bodyBuffer.toString("utf8")) as Record<
            string,
            unknown
          >;
          if (typeof json.model === "string") {
            const mapped = resolveUpstreamModel(json.model);
            if (mapped !== json.model) {
              json.model = mapped;
              bodyBuffer = Buffer.from(JSON.stringify(json), "utf8");
            }
          }
        } catch {
          // Leave malformed/non-JSON request body untouched
        }
      }

      const isModelsListEndpoint =
        req.method === "GET" &&
        /\/models\/?$/.test(upstreamUrl.pathname);

      const forwardHeaders: Record<string, string | string[]> = {};
      for (const [key, val] of Object.entries(req.headers)) {
        if (!val) continue;
        const lower = key.toLowerCase();
        if (
          lower === "host" ||
          lower === "connection" ||
          lower === "content-length" ||
          (isModelsListEndpoint && lower === "accept-encoding")
        ) {
          continue;
        }
        forwardHeaders[key] = val;
      }
      forwardHeaders.host = upstreamUrl.host;
      if (bodyBuffer.length > 0) {
        forwardHeaders["content-length"] = String(bodyBuffer.length);
      }

      const transport =
        upstreamUrl.protocol === "https:" ? httpsRequest : httpRequest;

      const proxyReq = transport(
        upstreamUrl,
        {
          method: req.method,
          headers: forwardHeaders,
        },
        (proxyRes) => {
          const status = proxyRes.statusCode ?? 502;
          if (isModelsListEndpoint && status >= 200 && status < 300) {
            const chunks: Buffer[] = [];
            proxyRes.on("data", (c: Buffer | string) =>
              chunks.push(Buffer.isBuffer(c) ? c : Buffer.from(c)),
            );
            proxyRes.on("end", () => {
              const rawText = Buffer.concat(chunks).toString("utf8");
              const rewritten = transformModelsPayload(rawText);
              const outHeaders = { ...proxyRes.headers };
              delete outHeaders["content-encoding"];
              delete outHeaders["transfer-encoding"];
              outHeaders["content-length"] = String(Buffer.byteLength(rewritten));
              res.writeHead(status, outHeaders);
              res.end(rewritten);
            });
            return;
          }

          // Stream response & SSE directly without buffering
          res.writeHead(status, proxyRes.headers);
          proxyRes.pipe(res);
        },
      );

      proxyReq.on("error", (err) => {
        if (!res.headersSent) {
          const body = JSON.stringify({
            error: {
              message: `applefy proxy upstream error: ${err.message}`,
              type: "proxy_error",
            },
          });
          res.writeHead(502, {
            "content-type": "application/json",
            "content-length": Buffer.byteLength(body),
          });
          res.end(body);
        } else {
          res.destroy(err);
        }
      });

      req.on("aborted", () => proxyReq.destroy());

      if (bodyBuffer.length > 0) {
        proxyReq.write(bodyBuffer);
      }
      proxyReq.end();
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      const body = JSON.stringify({
        error: { message: `applefy proxy internal error: ${msg}` },
      });
      if (!res.headersSent) {
        res.writeHead(500, { "content-type": "application/json" });
      }
      res.end(body);
    }
  });

  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(bindPort, bindHost, () => {
      server.removeListener("error", reject);
      resolve();
    });
  });

  const addr = server.address();
  const actualPort =
    typeof addr === "object" && addr ? addr.port : bindPort;
  const url = `http://${bindHost}:${actualPort}`;

  return {
    server,
    host: bindHost,
    port: actualPort,
    url,
    target: options.target,
    resolveUpstreamModel,
    close: () =>
      new Promise<void>((resolve, reject) => {
        server.close((err) => (err ? reject(err) : resolve()));
      }),
  };
}
