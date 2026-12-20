/**
 * Apple product-line naming presets:
 * - "modern": Pro Max / Pro / <Base> / e (plus Plus for legacy big models like Argon, and SE below e/mini)
 * - "ultra": Introduces Ultra above Pro Max for 4-tier flagship families (e.g. Claude Fable = Ultra, Opus = Pro Max, Sonnet = Pro, Haiku = e)
 * - "air-mini": Pro Max / Pro / Air / mini (and SE for nano)
 */
export type AppleStyle = "modern" | "ultra" | "air-mini";

export type AppleTierKey =
  | "ultra_or_promax"
  | "promax"
  | "pro_or_promax"
  | "pro"
  | "plus"
  | "base_or_pro"
  | "base"
  | "air"
  | "entry"
  | "sub_entry";

export interface ModelDescriptor {
  /** Provider model identifier, e.g. "gemini-4-carbon" or "anthropic/claude-opus-5.5" */
  id?: string;
  /** Current human-readable display name, e.g. "Gemini 4 Carbon" or "Opus" */
  name?: string;
  /** Optional provider identifier, e.g. "google", "openai", "anthropic", "openrouter" */
  provider?: string;
}

export interface CustomRenameRule {
  /** Case-insensitive substring or RegExp tested against model ID and display name */
  match: string | RegExp;
  /** Replacement display name (supports $1..$9 if match is a RegExp) or transform callback */
  replace: string | ((descriptor: ModelDescriptor) => string);
}

export interface ApplefyOptions {
  /**
   * Apple naming lineup preset.
   * @default "modern"
   */
  style?: AppleStyle;
  /**
   * Append the original codename in parentheses, e.g. "Gemini 4 Pro Max (Carbon)".
   * @default false
   */
  showOriginal?: boolean;
  /**
   * Also rename extended multi-tier vendor families (Qwen Max/Plus/Flash, DeepSeek Pro/Flash, GLM Highspeed/Flash/Turbo).
   * @default true
   */
  extendedVendors?: boolean;
  /**
   * Exact model ID or display name overrides (case-insensitive lookup), checked before built-in rules.
   */
  overrides?: Record<string, string>;
  /**
   * Custom regex or substring rules checked before built-in rules.
   */
  customRules?: CustomRenameRule[];
}

export interface ApplefyMatch {
  /** Final formatted display name, preserving vendor prefixes ("Google: ") and qualifier tags ("(AU)") */
  name: string;
  /** Core Apple-styled model name without outer vendor prefix or parenthetical tags, e.g. "Gemini 4 Pro Max" */
  coreName: string;
  /** Kebab-case Apple model slug suitable for proxy/virtual model IDs, e.g. "gemini-4-pro-max" */
  slug: string;
  /** Canonical model family, e.g. "Gemini", "GPT", "GPT Image", "Claude", "Qwen", "DeepSeek", "GLM" */
  family: string;
  /** Normalized version string if present, e.g. "4", "6.3", "5.5" */
  version?: string;
  /** Resolved Apple tier suffix, e.g. "Pro Max", "Pro", "Plus", "Air", "", "e", "mini", "SE", "Ultra" */
  appleTier: string;
  /** Original vendor codename that was translated (e.g. "Carbon", "Astra", "Opus"), if applicable */
  originalCodename?: string;
  /** Optional 8-digit checkpoint date extracted from ID (e.g. "20251001") */
  checkpointDate?: string;
  /** Whether `name` differs from the original input display name */
  changed: boolean;
}
