export {
  applefy,
  applefyModel,
  buildAppleSlugTable,
  matchAndApplefy,
  parseApplefyOptions,
  toAppleSlug,
  type AppleStyle,
  type ApplefyMatch,
  type ApplefyOptions,
  type CustomRenameRule,
  type ModelDescriptor,
  type SlugMappingEntry,
} from "./core/index.ts";

export {
  ApplefyOpenCodeV1Plugin,
  applyOpenCodeV1Config,
  createOpenCodePlugin,
  setupOpenCodeV2,
  type DualOpenCodePlugin,
  type OpenCodeV2Context,
} from "./opencode.ts";

export {
  FALLBACK_PI_CATALOG,
  applefyPiExtension,
  loadPiApplefyState,
  parseJsoncObject,
  resetPiModelsJson,
  resolvePiAgentDir,
  savePiApplefyState,
  syncPiModelsJson,
  type PiApplefyState,
  type PiCatalogModel,
  type PiSyncResult,
} from "./pi.ts";

export {
  formatClaudeStatusLine,
  installClaudeStatusLine,
  resolveClaudeConfigDir,
  uninstallClaudeStatusLine,
  type ClaudeStatusLineFormatOptions,
  type ClaudeStatusLinePayload,
} from "./claude.ts";

export {
  startApplefyProxy,
  type ApplefyProxyOptions,
  type RunningApplefyProxy,
} from "./proxy.ts";

import applefyOpenCodePlugin from "./opencode.ts";

/**
 * Default export is the OpenCode v2 & v1 compatible plugin definition,
 * allowing `"plugins": ["applefy"]` in `opencode.json(c)` out of the box.
 */
export default applefyOpenCodePlugin;
