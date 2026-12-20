import { matchAndApplefy, toAppleSlug } from "./rules.ts";
import type {
  AppleStyle,
  ApplefyMatch,
  ApplefyOptions,
  CustomRenameRule,
  ModelDescriptor,
} from "./types.ts";

export type {
  AppleStyle,
  ApplefyMatch,
  ApplefyOptions,
  CustomRenameRule,
  ModelDescriptor,
};
export { matchAndApplefy, toAppleSlug };

/**
 * Rename a model ID or display name using iPhone naming rules.
 * Returns the renamed string if a rule matches, or the original string unchanged.
 *
 * @example
 * applefy("gemini 4 carbon") // => "Gemini 4 Pro Max"
 * applefy("gemini 4 neon")   // => "Gemini 4 Pro"
 * applefy("gpt 6.3 astra")   // => "GPT 6.3 Pro Max"
 */
export function applefy(
  input: string | ModelDescriptor,
  options?: ApplefyOptions,
): string {
  const match = matchAndApplefy(input, options);
  if (match) return match.name;
  if (typeof input === "string") return input;
  return input.name ?? input.id ?? "";
}

/**
 * Rename a structured model descriptor `{ id, name, provider }`.
 * Returns the new display name ONLY when a rule matched and changed the display name;
 * otherwise returns `null` so callers can skip unnecessary updates.
 */
export function applefyModel(
  descriptor: ModelDescriptor,
  options?: ApplefyOptions,
): string | null {
  const match = matchAndApplefy(descriptor, options);
  if (!match || !match.changed) return null;
  return match.name;
}

/**
 * Parse Options from an untyped plugin/config record safely.
 */
export function parseApplefyOptions(raw: unknown): ApplefyOptions {
  if (!raw || typeof raw !== "object") return {};
  const obj = raw as Record<string, unknown>;
  const opts: ApplefyOptions = {};

  if (
    obj.style === "modern" ||
    obj.style === "ultra" ||
    obj.style === "air-mini"
  ) {
    opts.style = obj.style;
  }
  if (typeof obj.showOriginal === "boolean") {
    opts.showOriginal = obj.showOriginal;
  }
  if (typeof obj.extendedVendors === "boolean") {
    opts.extendedVendors = obj.extendedVendors;
  }
  if (obj.overrides && typeof obj.overrides === "object" && !Array.isArray(obj.overrides)) {
    const overrides: Record<string, string> = {};
    for (const [k, v] of Object.entries(obj.overrides as Record<string, unknown>)) {
      if (typeof v === "string") overrides[k] = v;
    }
    opts.overrides = overrides;
  }
  if (Array.isArray(obj.customRules)) {
    const customRules: CustomRenameRule[] = [];
    for (const item of obj.customRules) {
      if (item && typeof item === "object") {
        const r = item as Record<string, unknown>;
        if (
          (typeof r.match === "string" || r.match instanceof RegExp) &&
          (typeof r.replace === "string" || typeof r.replace === "function")
        ) {
          customRules.push({
            match: r.match,
            replace: r.replace as CustomRenameRule["replace"],
          });
        }
      }
    }
    opts.customRules = customRules;
  }
  return opts;
}

export interface SlugMappingEntry {
  /** Generated collision-free Apple model ID, e.g. "gpt-6.3-pro-max" */
  appleId: string;
  /** Apple human-readable display name, e.g. "GPT 6.3 Pro Max" */
  appleName: string;
  /** Original upstream model ID, e.g. "gpt-6.3-astra" */
  upstreamId: string;
  /** Original upstream display name if available */
  upstreamName?: string;
}

/**
 * Build a collision-free bidirectional slug table for a list of upstream models
 * (used by the transparent HTTP proxy and virtual-model routers).
 */
export function buildAppleSlugTable(
  models: ReadonlyArray<string | ModelDescriptor>,
  options?: ApplefyOptions,
): {
  entries: SlugMappingEntry[];
  toUpstream: Map<string, string>;
  toApple: Map<string, SlugMappingEntry>;
} {
  const entries: SlugMappingEntry[] = [];
  const toUpstream = new Map<string, string>();
  const toApple = new Map<string, SlugMappingEntry>();
  const usedAppleIds = new Set<string>();

  for (const item of models) {
    const desc: ModelDescriptor =
      typeof item === "string" ? { id: item, name: item } : item;
    const upstreamId = desc.id?.trim();
    if (!upstreamId) continue;

    const match = matchAndApplefy(desc, options);
    if (!match) continue;

    let candidateId = match.slug;
    // Preserve provider namespace if upstream ID had one (e.g. OpenRouter "google/gemini-4-carbon" -> "google/gemini-4-pro-max")
    const slashIdx = upstreamId.lastIndexOf("/");
    if (slashIdx > 0) {
      const prefix = upstreamId.slice(0, slashIdx).replace(/^~/, "");
      candidateId = `${prefix}/${candidateId}`;
    }

    if (usedAppleIds.has(candidateId) && toUpstream.get(candidateId) !== upstreamId) {
      // Disambiguate collisions by appending sanitized upstream suffix
      const fallback = `${candidateId}-${toAppleSlug(upstreamId)}`;
      candidateId = fallback;
    }

    usedAppleIds.add(candidateId);
    const entry: SlugMappingEntry = {
      appleId: candidateId,
      appleName: match.name,
      upstreamId,
      upstreamName: desc.name,
    };
    entries.push(entry);
    toUpstream.set(candidateId, upstreamId);
    toUpstream.set(candidateId.toLowerCase(), upstreamId);
    toApple.set(upstreamId, entry);
  }

  return { entries, toUpstream, toApple };
}
