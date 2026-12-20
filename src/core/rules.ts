import type {
  AppleStyle,
  ApplefyMatch,
  ApplefyOptions,
  ModelDescriptor,
} from "./types.ts";

type SemanticTier =
  | "four_tier_top" // Claude Fable / Mythos: Pro Max (modern/air-mini) or Ultra (ultra)
  | "promax" // Carbon, Astra, Qwen Max: Pro Max
  | "four_tier_second" // Claude Opus: Pro (modern/air-mini) or Pro Max (ultra)
  | "pro" // Neon, Sol, Sunburst, Pro, Qwen Plus: Pro
  | "plus" // Argon: Plus
  | "four_tier_mid" // Claude Sonnet: "" (modern), Pro (ultra), Air (air-mini)
  | "mid" // Helium, Terra, Flash, Flare: "" (modern/ultra), Air (air-mini)
  | "plain_base" // GPT-5.4, GLM-5.3: "" across all styles
  | "air" // GLM Highspeed: Air
  | "entry" // Hydrogen, Luna, Haiku, Flash-Lite, mini, Turbo: e (modern/ultra) or mini (air-mini)
  | "sub_entry"; // nano: SE

interface ParsedRawModel {
  family: string;
  version?: string;
  tier: SemanticTier;
  originalCodename?: string;
  qualifiers: string[];
  checkpointDate?: string;
}

const KNOWN_FAMILY_STARTERS =
  /^(gemini|gpt|claude|qwen|deepseek|glm|opus|sonnet|haiku|fable|mythos)\b/i;

function resolveTierLabel(
  tier: SemanticTier,
  style: AppleStyle,
  version: string | undefined,
): { label: string; attachToVersion: boolean } {
  switch (tier) {
    case "four_tier_top":
      return {
        label: style === "ultra" ? "Ultra" : "Pro Max",
        attachToVersion: false,
      };
    case "promax":
      return { label: "Pro Max", attachToVersion: false };
    case "four_tier_second":
      return {
        label: style === "ultra" ? "Pro Max" : "Pro",
        attachToVersion: false,
      };
    case "pro":
      return { label: "Pro", attachToVersion: false };
    case "plus":
      return { label: "Plus", attachToVersion: false };
    case "four_tier_mid":
      if (style === "ultra") return { label: "Pro", attachToVersion: false };
      if (style === "air-mini") return { label: "Air", attachToVersion: false };
      return { label: "", attachToVersion: false };
    case "mid":
      return {
        label: style === "air-mini" ? "Air" : "",
        attachToVersion: false,
      };
    case "plain_base":
      return { label: "", attachToVersion: false };
    case "air":
      return { label: "Air", attachToVersion: false };
    case "entry": {
      if (style === "air-mini") {
        return { label: "mini", attachToVersion: false };
      }
      // Attach "e" (like iPhone 16e -> Gemini 4e / GPT 6e) only when version ends with a digit.
      // For versionless or letter-suffixed versions (e.g. "GPT Luna Latest", "GPT 4o mini"), use "SE" (like iPhone SE).
      if (version && /\d$/.test(version)) {
        return { label: "e", attachToVersion: true };
      }
      return { label: "SE", attachToVersion: false };
    }
    case "sub_entry":
      return { label: "SE", attachToVersion: false };
  }
}

export function toAppleSlug(coreName: string, checkpointDate?: string): string {
  const base = coreName
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9.]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return checkpointDate ? `${base}-${checkpointDate}` : base;
}

function splitDisplayAffixes(rawName: string | undefined): {
  vendorPrefix: string;
  cleanName: string;
  parenSuffix: string;
} {
  if (!rawName) {
    return { vendorPrefix: "", cleanName: "", parenSuffix: "" };
  }

  let working = rawName.trim();
  let vendorPrefix = "";

  const prefixMatch = working.match(/^([A-Za-z0-9 .+-]+:\s+)(.+)$/);
  if (prefixMatch && KNOWN_FAMILY_STARTERS.test(prefixMatch[2])) {
    vendorPrefix = prefixMatch[1];
    working = prefixMatch[2];
  }

  let parenSuffix = "";
  const parenMatch = working.match(/^(.*?)(\s*(?:\([^)]+\)\s*)+)$/);
  if (parenMatch && parenMatch[1].trim().length > 0) {
    working = parenMatch[1].trim();
    parenSuffix = " " + parenMatch[2].trim();
  }

  return { vendorPrefix, cleanName: working, parenSuffix };
}

interface NormalizedSource {
  core: string;
  checkpointDate?: string;
  implicitParens: string[];
}

function normalizeIdOrText(raw: string): NormalizedSource {
  let s = raw.trim();
  const implicitParens: string[] = [];

  // Strip leading tilde (~openai/...) and OpenCode thinking variant (#high)
  s = s.replace(/^~/, "").replace(/#[a-z0-9_-]+$/i, "");

  // Handle OpenRouter colon tags (:free, :extended, :thinking, etc.)
  const colonMatch = s.match(/^([^:]+):([a-z0-9_-]+)$/i);
  if (colonMatch && !/^v\d+$/i.test(colonMatch[2])) {
    // Note: Bedrock uses -v1:0 which we strip right below; check for Bedrock first
    if (!/-v\d+$/i.test(colonMatch[1])) {
      s = colonMatch[1];
      implicitParens.push(`(${colonMatch[2]})`);
    }
  }

  // Strip Bedrock version suffix (-v1:0, :0)
  s = s.replace(/-v\d+:\d+$/i, "").replace(/:\d+$/i, "");

  // Strip slash provider prefix (google/gemini-4-carbon, anthropic/claude-opus-5.5, accounts/.../models/...)
  if (s.includes("/")) {
    const parts = s.split("/");
    s = parts[parts.length - 1] ?? s;
  }

  // Strip Bedrock regional/vendor dot prefix (global.anthropic.claude-..., au.anthropic.claude-..., anthropic.claude-...)
  const bedrockMatch = s.match(
    /^(?:(global|us|eu|au|apac)\.)?(?:anthropic|openai|google|meta|deepseek|qwen|mistral)\.(.+)$/i,
  );
  if (bedrockMatch) {
    if (bedrockMatch[1] && bedrockMatch[1].toLowerCase() !== "global") {
      implicitParens.push(`(${bedrockMatch[1].toUpperCase()})`);
    }
    s = bedrockMatch[2];
  }

  // Extract trailing date checkpoints (-20251001 or -2024-11-20)
  let checkpointDate: string | undefined;
  const compactDateMatch = s.match(/^(.*?)[-_](20\d{6})$/);
  if (compactDateMatch && compactDateMatch[1]) {
    s = compactDateMatch[1];
    checkpointDate = compactDateMatch[2];
  } else {
    const isoDateMatch = s.match(/^(.*?)[-_](20\d{2}-\d{2}-\d{2})$/);
    if (isoDateMatch && isoDateMatch[1]) {
      s = isoDateMatch[1];
      checkpointDate = isoDateMatch[2].replace(/-/g, "");
    }
  }

  return { core: s.trim(), checkpointDate, implicitParens };
}

function normalizeQualifierTokens(
  rawTail: string | undefined,
  cleanName: string,
): { qualifiers: string[]; extraParens: string[] } {
  if (!rawTail) return { qualifiers: [], extraParens: [] };
  const tokens = rawTail
    .trim()
    .split(/[-_\s]+/)
    .filter(Boolean);

  const qualifiers: string[] = [];
  const extraParens: string[] = [];

  for (const tok of tokens) {
    const lower = tok.toLowerCase();
    if (lower === "latest") {
      qualifiers.push("Latest");
    } else if (lower === "preview") {
      qualifiers.push("Preview");
    } else if (lower === "customtools") {
      qualifiers.push("Custom Tools");
    } else if (lower === "custom") {
      qualifiers.push("Custom");
    } else if (lower === "tools") {
      qualifiers.push("Tools");
    } else if (lower === "healthcare") {
      qualifiers.push("Healthcare");
    } else if (lower === "codex") {
      qualifiers.push("Codex");
    } else if (lower === "exp" || lower === "experimental") {
      qualifiers.push("Experimental");
    } else if (lower === "batch") {
      if (!/\(batch\)/i.test(cleanName)) extraParens.push("(Batch)");
    } else if (lower === "fast") {
      if (!/\(fast\)/i.test(cleanName)) extraParens.push("(Fast)");
    } else if (/^\d{4}$/.test(lower)) {
      // Short MMDD checkpoint like 0813 or 1017: keep only if original display name showed it
      if (!cleanName || cleanName.includes(lower)) {
        qualifiers.push(lower);
      }
    } else {
      qualifiers.push(tok.charAt(0).toUpperCase() + tok.slice(1));
    }
  }

  return { qualifiers, extraParens };
}

function capitalizeCodename(raw: string): string {
  const lower = raw.toLowerCase().replace(/\s+/g, "-");
  const table: Record<string, string> = {
    carbon: "Carbon",
    neon: "Neon",
    argon: "Argon",
    helium: "Helium",
    hydrogen: "Hydrogen",
    "flash-lite": "Flash-Lite",
    flash: "Flash",
    ultra: "Ultra",
    astra: "Astra",
    sol: "Sol",
    terra: "Terra",
    luna: "Luna",
    sunburst: "Sunburst",
    flare: "Flare",
    mini: "mini",
    nano: "nano",
    fable: "Fable",
    mythos: "Mythos",
    opus: "Opus",
    sonnet: "Sonnet",
    haiku: "Haiku",
    max: "Max",
    plus: "Plus",
    highspeed: "Highspeed",
    turbo: "Turbo",
  };
  return table[lower] ?? raw;
}

function parseGemini(
  source: string,
  cleanName: string,
): { parsed: ParsedRawModel; extraParens: string[] } | null {
  // Exclude specialized non-chat/robotics/embedding/live lines
  if (/^gemini[-_\s]+(robotics|live|embedding|tts|transcribe|veo)/i.test(source)) {
    return null;
  }

  // Case 1: Versionless "Gemini Helium" -> Gemini 4 (Google dropped "4" from Gemini Helium in Dec 2026)
  const heliumNoVer = source.match(
    /^gemini[-_\s]+helium(?:[-_\s]+(.+))?$/i,
  );
  if (heliumNoVer) {
    const { qualifiers, extraParens } = normalizeQualifierTokens(
      heliumNoVer[1],
      cleanName,
    );
    return {
      parsed: {
        family: "Gemini",
        version: "4",
        tier: "mid",
        originalCodename: "Helium",
        qualifiers,
      },
      extraParens,
    };
  }

  // Case 2: Versioned Gemini, e.g. gemini-4-carbon, gemini-3.5-flash-lite, gemini-3.1-pro-preview
  const versioned = source.match(
    /^gemini[-_\s]*(\d+(?:\.\d+)?)[-_\s]+(carbon|neon|argon|helium|hydrogen|flash[-_\s]+lite|flash|pro|ultra)(?:[-_\s]+(.+))?$/i,
  );
  if (versioned) {
    const version = versioned[1];
    const rawTier = versioned[2].toLowerCase().replace(/[\s_]+/g, "-");
    const { qualifiers, extraParens } = normalizeQualifierTokens(
      versioned[3],
      cleanName,
    );

    const tierMap: Record<
      string,
      { tier: SemanticTier; codename?: string }
    > = {
      carbon: { tier: "promax", codename: "Carbon" },
      neon: { tier: "pro", codename: "Neon" },
      argon: { tier: "plus", codename: "Argon" },
      helium: { tier: "mid", codename: "Helium" },
      hydrogen: { tier: "entry", codename: "Hydrogen" },
      "flash-lite": { tier: "entry", codename: "Flash-Lite" },
      flash: { tier: "mid", codename: "Flash" },
      pro: { tier: "pro" },
      ultra: { tier: "four_tier_top", codename: "Ultra" },
    };

    const mapped = tierMap[rawTier];
    if (!mapped) return null;

    return {
      parsed: {
        family: "Gemini",
        version,
        tier: mapped.tier,
        originalCodename: mapped.codename,
        qualifiers,
      },
      extraParens,
    };
  }

  // Case 3: Versionless tier aliases like gemini-flash-latest, gemini-flash-lite-latest, gemini-pro-latest
  const versionless = source.match(
    /^gemini[-_\s]+(carbon|neon|argon|hydrogen|flash[-_\s]+lite|flash|pro|ultra)(?:[-_\s]+(.+))?$/i,
  );
  if (versionless) {
    const rawTier = versionless[1].toLowerCase().replace(/[\s_]+/g, "-");
    const { qualifiers, extraParens } = normalizeQualifierTokens(
      versionless[2],
      cleanName,
    );
    const tierMap: Record<
      string,
      { tier: SemanticTier; codename?: string }
    > = {
      carbon: { tier: "promax", codename: "Carbon" },
      neon: { tier: "pro", codename: "Neon" },
      argon: { tier: "plus", codename: "Argon" },
      hydrogen: { tier: "entry", codename: "Hydrogen" },
      "flash-lite": { tier: "entry", codename: "Flash-Lite" },
      flash: { tier: "mid", codename: "Flash" },
      pro: { tier: "pro" },
      ultra: { tier: "four_tier_top", codename: "Ultra" },
    };
    const mapped = tierMap[rawTier];
    if (!mapped) return null;
    return {
      parsed: {
        family: "Gemini",
        tier: mapped.tier,
        originalCodename: mapped.codename,
        qualifiers,
      },
      extraParens,
    };
  }

  return null;
}

function parseGptImage(
  source: string,
  cleanName: string,
): { parsed: ParsedRawModel; extraParens: string[] } | null {
  const m = source.match(
    /^gpt[-_\s]+image[-_\s]+(\d+(?:\.\d+)?)(?:[-_\s]+(sunburst|flare|pro|mini|nano))?(?:[-_\s]+(.+))?$/i,
  );
  if (!m) return null;

  const version = m[1];
  const rawTier = m[2]?.toLowerCase();
  const { qualifiers, extraParens } = normalizeQualifierTokens(m[3], cleanName);

  let tier: SemanticTier = "plain_base";
  let originalCodename: string | undefined;

  if (rawTier === "sunburst") {
    tier = "pro";
    originalCodename = "Sunburst";
  } else if (rawTier === "flare") {
    tier = "mid";
    originalCodename = "Flare";
  } else if (rawTier === "pro") {
    tier = "pro";
  } else if (rawTier === "mini") {
    tier = "entry";
    originalCodename = "mini";
  } else if (rawTier === "nano") {
    tier = "sub_entry";
    originalCodename = "nano";
  }

  return {
    parsed: {
      family: "GPT Image",
      version,
      tier,
      originalCodename,
      qualifiers,
    },
    extraParens,
  };
}

function parseGpt(
  source: string,
  cleanName: string,
): { parsed: ParsedRawModel; extraParens: string[] } | null {
  // Exclude specialized OpenAI families
  if (
    /^gpt[-_\s]+(image|realtime|live|transcribe|audio|oss|daybreak|rosalind)/i.test(
      source,
    )
  ) {
    return null;
  }

  const m = source.match(
    /^gpt(?:[-_\s]+(\d+(?:\.\d+)?o?))?(?:[-_\s]+(astra|sol|terra|luna|pro|mini|nano))?(?:[-_\s]+(.+))?$/i,
  );
  if (!m) return null;

  const version = m[1];
  const rawTier = m[2]?.toLowerCase();
  const tail = m[3];

  // Must have either a version or a known tier codename
  if (!version && !rawTier) return null;

  // Leave specialty non-tier models like "gpt-5.3-codex" or "gpt-6-cyber" untouched
  // unless they carry an explicit tier codename (e.g. "gpt-6.2-astra-healthcare").
  if (!rawTier && tail) {
    return null;
  }

  const { qualifiers, extraParens } = normalizeQualifierTokens(tail, cleanName);

  let tier: SemanticTier = "plain_base";
  let originalCodename: string | undefined;

  switch (rawTier) {
    case "astra":
      tier = "promax";
      originalCodename = "Astra";
      break;
    case "sol":
      tier = "pro";
      originalCodename = "Sol";
      break;
    case "terra":
      tier = "mid";
      originalCodename = "Terra";
      break;
    case "luna":
      tier = "entry";
      originalCodename = "Luna";
      break;
    case "pro":
      tier = "pro";
      break;
    case "mini":
      tier = "entry";
      originalCodename = "mini";
      break;
    case "nano":
      tier = "sub_entry";
      originalCodename = "nano";
      break;
    case undefined:
      tier = "plain_base";
      break;
  }

  return {
    parsed: {
      family: "GPT",
      version,
      tier,
      originalCodename,
      qualifiers,
    },
    extraParens,
  };
}

function parseClaude(
  source: string,
  cleanName: string,
): { parsed: ParsedRawModel; extraParens: string[] } | null {
  const tierLookup: Record<string, { tier: SemanticTier; codename: string }> = {
    fable: { tier: "four_tier_top", codename: "Fable" },
    mythos: { tier: "four_tier_top", codename: "Mythos" },
    opus: { tier: "four_tier_second", codename: "Opus" },
    sonnet: { tier: "four_tier_mid", codename: "Sonnet" },
    haiku: { tier: "entry", codename: "Haiku" },
  };

  // Pattern A: claude-<tier>[-<major>[.<minor>|-<minor>]][-<tail>]
  // Also handles bare Claude Code short names like "Opus", "Sonnet 5.5" when matched carefully
  const patternA = source.match(
    /^(?:claude[-_\s]+)?(fable|mythos|opus|sonnet|haiku)(?:[-_\s]+(\d+)(?:[.-](\d{1,2}))?)?(?:[-_\s]+(.+))?$/i,
  );
  if (patternA) {
    // Only allow omitting "claude" prefix if there's no ambiguous trailing junk
    const hasClaudePrefix = /^claude\b/i.test(source);
    if (!hasClaudePrefix && patternA[4]) {
      return null;
    }
    const rawTier = patternA[1].toLowerCase();
    const mapped = tierLookup[rawTier];
    if (!mapped) return null;
    const version = patternA[2]
      ? patternA[3]
        ? `${patternA[2]}.${patternA[3]}`
        : patternA[2]
      : undefined;
    const { qualifiers, extraParens } = normalizeQualifierTokens(
      patternA[4],
      cleanName,
    );

    return {
      parsed: {
        family: "Claude",
        version,
        tier: mapped.tier,
        originalCodename: mapped.codename,
        qualifiers,
      },
      extraParens,
    };
  }

  // Pattern B (legacy Claude 3 / 3.5 / 3.7): claude-<major>[.<minor>|-<minor>]-<tier>[-<tail>]
  const patternB = source.match(
    /^claude[-_\s]+(\d+)(?:[.-](\d{1,2}))?[-_\s]+(fable|mythos|opus|sonnet|haiku)(?:[-_\s]+(.+))?$/i,
  );
  if (patternB) {
    const rawTier = patternB[3].toLowerCase();
    const mapped = tierLookup[rawTier];
    if (!mapped) return null;
    const version = patternB[2] ? `${patternB[1]}.${patternB[2]}` : patternB[1];
    const { qualifiers, extraParens } = normalizeQualifierTokens(
      patternB[4],
      cleanName,
    );

    return {
      parsed: {
        family: "Claude",
        version,
        tier: mapped.tier,
        originalCodename: mapped.codename,
        qualifiers,
      },
      extraParens,
    };
  }

  return null;
}

function parseExtendedVendors(
  source: string,
  cleanName: string,
): { parsed: ParsedRawModel; extraParens: string[] } | null {
  // Skip open-weight parameter-count identifiers (e.g. qwen3-32b, qwen3-235b-a22b)
  if (/\b\d+b\b/i.test(source) || /\b\d+b\b/i.test(cleanName)) {
    return null;
  }

  // 1. Qwen commercial tiers: qwen3.8-max, qwen3.7-plus, qwen3.8-flash, qwen4-max
  const qwen = source.match(
    /^qwen[-_\s]*(\d+(?:\.\d+)?)[-_\s]+(max|plus|flash|turbo)(?:[-_\s]+(.+))?$/i,
  );
  if (qwen) {
    const version = qwen[1];
    const rawTier = qwen[2].toLowerCase();
    const { qualifiers, extraParens } = normalizeQualifierTokens(
      qwen[3],
      cleanName,
    );
    const map: Record<string, { tier: SemanticTier; codename: string }> = {
      max: { tier: "promax", codename: "Max" },
      plus: { tier: "pro", codename: "Plus" },
      flash: { tier: "mid", codename: "Flash" },
      turbo: { tier: "entry", codename: "Turbo" },
    };
    const mapped = map[rawTier];
    if (!mapped) return null;
    return {
      parsed: {
        family: "Qwen",
        version,
        tier: mapped.tier,
        originalCodename: mapped.codename,
        qualifiers,
      },
      extraParens,
    };
  }

  // 2. DeepSeek V4 / V4.1 Pro & Flash (note: ID "deepseek-flash" has version "V4.1" in display name "DeepSeek V4.1 Flash"!)
  const dsCandidate =
    /^deepseek[-_\s]+v?\d/i.test(source) || !/^deepseek[-_\s]+v?\d/i.test(cleanName)
      ? source
      : cleanName;
  const deepseek = dsCandidate.match(
    /^deepseek[-_\s]+v?(\d+(?:\.\d+)?)[-_\s]+(pro|flash|lite)(?:[-_\s]+(.+))?$/i,
  );
  if (deepseek) {
    const version = deepseek[1];
    const rawTier = deepseek[2].toLowerCase();
    const { qualifiers, extraParens } = normalizeQualifierTokens(
      deepseek[3],
      cleanName,
    );
    const map: Record<string, { tier: SemanticTier; codename?: string }> = {
      pro: { tier: "pro" },
      flash: { tier: "mid", codename: "Flash" },
      lite: { tier: "entry", codename: "Lite" },
    };
    const mapped = map[rawTier];
    if (!mapped) return null;
    return {
      parsed: {
        family: "DeepSeek",
        version,
        tier: mapped.tier,
        originalCodename: mapped.codename,
        qualifiers,
      },
      extraParens,
    };
  }

  // 3. GLM 5.x tiers: glm-5.3, glm-5.3-highspeed, glm-5.3-flash, glm-5-turbo
  const glm = source.match(
    /^glm[-_\s]+(\d+(?:\.\d+)?)(?:[-_\s]+(plus|highspeed|air|flash|turbo))?(?:[-_\s]+(.+))?$/i,
  );
  if (glm && !glm[3]) {
    const version = glm[1];
    const rawTier = glm[2]?.toLowerCase();
    let tier: SemanticTier = "plain_base";
    let originalCodename: string | undefined;
    if (rawTier === "plus") {
      tier = "pro";
      originalCodename = "Plus";
    } else if (rawTier === "highspeed") {
      tier = "air";
      originalCodename = "Highspeed";
    } else if (rawTier === "air") {
      tier = "air";
    } else if (rawTier === "flash" || rawTier === "turbo") {
      tier = "entry";
      originalCodename = capitalizeCodename(rawTier);
    }
    return {
      parsed: {
        family: "GLM",
        version,
        tier,
        originalCodename,
        qualifiers: [],
      },
      extraParens: [],
    };
  }

  return null;
}

function tryCustomOverrides(
  descriptor: ModelDescriptor,
  baselineDisplay: string,
  options: ApplefyOptions,
): ApplefyMatch | null {
  const candidates = [descriptor.id, descriptor.name]
    .filter((v): v is string => Boolean(v && v.trim()))
    .map((v) => v.trim());

  if (options.overrides) {
    const lowerMap = new Map<string, string>();
    for (const [k, v] of Object.entries(options.overrides)) {
      lowerMap.set(k.trim().toLowerCase(), v);
    }
    for (const c of candidates) {
      const direct = lowerMap.get(c.toLowerCase());
      if (direct) {
        return {
          name: direct,
          coreName: direct,
          slug: toAppleSlug(direct),
          family: "Custom",
          appleTier: "",
          changed: direct !== baselineDisplay,
        };
      }
      const stripped = normalizeIdOrText(c).core.toLowerCase();
      const fromStripped = lowerMap.get(stripped);
      if (fromStripped) {
        return {
          name: fromStripped,
          coreName: fromStripped,
          slug: toAppleSlug(fromStripped),
          family: "Custom",
          appleTier: "",
          changed: fromStripped !== baselineDisplay,
        };
      }
    }
  }

  if (options.customRules && options.customRules.length > 0) {
    for (const rule of options.customRules) {
      for (const c of candidates) {
        if (typeof rule.match === "string") {
          if (c.toLowerCase().includes(rule.match.toLowerCase())) {
            const out =
              typeof rule.replace === "function"
                ? rule.replace(descriptor)
                : rule.replace;
            return {
              name: out,
              coreName: out,
              slug: toAppleSlug(out),
              family: "Custom",
              appleTier: "",
              changed: out !== baselineDisplay,
            };
          }
        } else {
          const rx = new RegExp(
            rule.match.source,
            rule.match.flags.includes("i")
              ? rule.match.flags
              : rule.match.flags + "i",
          );
          if (rx.test(c)) {
            const out =
              typeof rule.replace === "function"
                ? rule.replace(descriptor)
                : c.replace(rx, rule.replace);
            return {
              name: out,
              coreName: out,
              slug: toAppleSlug(out),
              family: "Custom",
              appleTier: "",
              changed: out !== baselineDisplay,
            };
          }
        }
      }
    }
  }

  return null;
}

export function matchAndApplefy(
  input: string | ModelDescriptor,
  options: ApplefyOptions = {},
): ApplefyMatch | null {
  const descriptor: ModelDescriptor =
    typeof input === "string" ? { id: input, name: input } : input;

  const rawId = descriptor.id?.trim() ?? "";
  const rawName = descriptor.name?.trim() ?? "";
  if (!rawId && !rawName) return null;

  const baselineDisplay = rawName || rawId;

  // 1. User overrides & custom rules take highest priority
  const customMatch = tryCustomOverrides(descriptor, baselineDisplay, options);
  if (customMatch) return customMatch;

  const style: AppleStyle = options.style ?? "modern";
  const showOriginal = options.showOriginal === true;
  const extendedVendors = options.extendedVendors !== false;

  const { vendorPrefix, cleanName, parenSuffix } = splitDisplayAffixes(
    rawName || undefined,
  );

  // Prefer parsing structural ID first (e.g. Claude Code passes id="claude-opus-5-5", name="Opus"),
  // falling back to cleanName if ID didn't match or lacked version details.
  const normFromId = rawId ? normalizeIdOrText(rawId) : null;
  const normFromName = cleanName ? normalizeIdOrText(cleanName) : null;

  const sourcesToTry: NormalizedSource[] = [];
  if (normFromId) sourcesToTry.push(normFromId);
  if (normFromName && normFromName.core.toLowerCase() !== normFromId?.core.toLowerCase()) {
    sourcesToTry.push(normFromName);
  }

  let matched: { parsed: ParsedRawModel; extraParens: string[] } | null = null;
  let activeSource: NormalizedSource | null = null;

  for (const src of sourcesToTry) {
    const candidate =
      parseGemini(src.core, cleanName) ??
      parseGptImage(src.core, cleanName) ??
      parseGpt(src.core, cleanName) ??
      parseClaude(src.core, cleanName) ??
      (extendedVendors ? parseExtendedVendors(src.core, cleanName) : null);

    if (candidate) {
      // If ID matched without a version (e.g. short alias) while cleanName HAS a version, check cleanName
      if (!candidate.parsed.version && src === normFromId && normFromName) {
        const nameCandidate =
          parseGemini(normFromName.core, cleanName) ??
          parseGptImage(normFromName.core, cleanName) ??
          parseGpt(normFromName.core, cleanName) ??
          parseClaude(normFromName.core, cleanName) ??
          (extendedVendors
            ? parseExtendedVendors(normFromName.core, cleanName)
            : null);
        if (nameCandidate?.parsed.version) {
          matched = nameCandidate;
          activeSource = normFromName;
          break;
        }
      }
      matched = candidate;
      activeSource = src;
      break;
    }
  }

  if (!matched || !activeSource) {
    return null;
  }

  const { parsed, extraParens } = matched;
  const checkpointDate =
    normFromId?.checkpointDate ?? normFromName?.checkpointDate;

  const { label: appleTier, attachToVersion } = resolveTierLabel(
    parsed.tier,
    style,
    parsed.version,
  );

  // Assemble core Apple product name: "<Family> <Version>[e] [<Tier>] [<Qualifiers...>]"
  const nameParts: string[] = [parsed.family];

  if (parsed.version) {
    if (attachToVersion && appleTier) {
      nameParts.push(`${parsed.version}${appleTier}`);
    } else {
      nameParts.push(parsed.version);
      if (appleTier) nameParts.push(appleTier);
    }
  } else if (appleTier) {
    nameParts.push(appleTier);
  }

  for (const q of parsed.qualifiers) {
    nameParts.push(q);
  }

  const coreName = nameParts.join(" ");

  // Assemble optional (OriginalCodename) and preserved parenthetical tags
  let originalTag = "";
  if (
    showOriginal &&
    parsed.originalCodename &&
    parsed.originalCodename.toLowerCase() !== appleTier.toLowerCase()
  ) {
    originalTag = ` (${parsed.originalCodename})`;
  }

  // Merge implicit parens (e.g. (:free) or (AU) from ID when rawName wasn't set) without duplicating parenSuffix
  const allExtraParens: string[] = [];
  if (!rawName || rawName === rawId) {
    for (const p of [...activeSource.implicitParens, ...extraParens]) {
      if (!parenSuffix.toLowerCase().includes(p.toLowerCase())) {
        allExtraParens.push(p);
      }
    }
  }
  const extraParenStr =
    allExtraParens.length > 0 ? ` ${allExtraParens.join(" ")}` : "";

  const finalName = `${vendorPrefix}${coreName}${originalTag}${parenSuffix}${extraParenStr}`;

  // Include extra qualifier parens like (Batch) / (Fast) in slug if present so proxy slugs stay distinct
  const slugBasis =
    allExtraParens.length > 0 || /\((batch|fast)\)/i.test(parenSuffix)
      ? `${coreName} ${parenSuffix} ${extraParenStr}`.replace(/[()]/g, " ")
      : coreName;
  const slug = toAppleSlug(slugBasis, checkpointDate);

  return {
    name: finalName,
    coreName,
    slug,
    family: parsed.family,
    version: parsed.version,
    appleTier,
    originalCodename: parsed.originalCodename,
    checkpointDate,
    changed: finalName !== baselineDisplay,
  };
}
