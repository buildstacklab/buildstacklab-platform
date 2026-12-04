import type { CodeDraftDto, SubmissionRecordDto } from '../services/api';
import { safeStorageSet } from './safeStorage';
import { isGenericDummyTemplate } from './starterTemplates';

export interface StoredDraft {
  code: string;
  updatedAt: number;
  synced: boolean;
}

export interface CodeCandidate {
  language: string;
  code: string;
  updatedAt: number;
  source: 'local' | 'cloud' | 'submission';
  synced?: boolean;
}

export interface ResolvedCodeResult {
  language: string;
  code: string;
  source: 'local' | 'cloud' | 'submission' | 'starter';
}

export const getScopedDraftKey = (scope: string, userPrefix: string, itemId: string, lang: string): string =>
  scope ? `learning_${scope}_code_${userPrefix}_${itemId}_${lang}` : `learning_code_${userPrefix}_${itemId}_${lang}`;

export const getLegacyDraftKey = (scope: string, itemId: string, lang: string): string =>
  scope ? `learning_${scope}_code_${itemId}_${lang}` : `learning_code_${itemId}_${lang}`;

export const getScopedLangKey = (scope: string, userPrefix: string, itemId: string): string =>
  scope ? `learning_${scope}_last_lang_${userPrefix}_${itemId}` : `learning_last_lang_${userPrefix}_${itemId}`;

export const getLegacyLangKey = (scope: string, itemId: string): string =>
  scope ? `learning_${scope}_last_lang_${itemId}` : `learning_last_lang_${itemId}`;

export const parseTimestampMs = (iso?: string): number => {
  if (!iso) return 0;
  const ms = Date.parse(iso);
  return Number.isFinite(ms) ? ms : 0;
};

export const parseStoredDraft = (raw: string | null): StoredDraft | null => {
  if (!raw || !raw.trim()) return null;
  if (raw.startsWith('{')) {
    try {
      const parsed = JSON.parse(raw) as Partial<StoredDraft>;
      if (typeof parsed.code === 'string') {
        if (!parsed.code.trim()) return null;
        return {
          code: parsed.code,
          updatedAt: Number(parsed.updatedAt) || 0,
          synced: Boolean(parsed.synced),
        };
      }
    } catch {
      // Treat as raw plain-text draft if not JSON
    }
  }
  return { code: raw, updatedAt: 0, synced: false };
};

export const readScopedStoredDraft = (
  scope: string,
  userPrefix: string,
  allowLegacy: boolean,
  itemId: string,
  lang: string
): StoredDraft | null => {
  if (typeof window === 'undefined' || !window.localStorage || !itemId || !lang) return null;
  try {
    const scoped = parseStoredDraft(localStorage.getItem(getScopedDraftKey(scope, userPrefix, itemId, lang)));
    if (scoped) return scoped;
    if (allowLegacy) {
      return parseStoredDraft(localStorage.getItem(getLegacyDraftKey(scope, itemId, lang)));
    }
  } catch {}
  return null;
};

export const readScopedLastLang = (
  scope: string,
  userPrefix: string,
  allowLegacy: boolean,
  itemId: string
): string | null => {
  if (typeof window === 'undefined' || !window.localStorage || !itemId) return null;
  try {
    const scoped = localStorage.getItem(getScopedLangKey(scope, userPrefix, itemId));
    if (scoped) return scoped;
    if (allowLegacy) {
      return localStorage.getItem(getLegacyLangKey(scope, itemId));
    }
  } catch {}
  return null;
};

export const writeStoredDraft = (
  key: string,
  code: string,
  options?: { updatedAt?: number; synced?: boolean }
): boolean =>
  safeStorageSet(
    key,
    JSON.stringify({
      code,
      updatedAt: options?.updatedAt ?? Date.now(),
      synced: options?.synced ?? false,
    })
  );

export const markStoredDraftSynced = (key: string, expectedCode: string, serverUpdatedAt?: string): void => {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    const current = parseStoredDraft(localStorage.getItem(key));
    if (!current || current.code !== expectedCode) return;
    writeStoredDraft(key, expectedCode, {
      updatedAt: parseTimestampMs(serverUpdatedAt) || current.updatedAt || Date.now(),
      synced: true,
    });
  } catch {}
};

export const removeDraftKeys = (scope: string, userPrefix: string, itemId: string, lang: string): void => {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    localStorage.removeItem(getScopedDraftKey(scope, userPrefix, itemId, lang));
    localStorage.removeItem(getLegacyDraftKey(scope, itemId, lang));
  } catch {}
};

const SOURCE_PRIORITY: Record<CodeCandidate['source'], number> = {
  cloud: 3,
  submission: 2,
  local: 1,
};

const isBetterCandidate = (next: CodeCandidate, current: CodeCandidate | null): boolean => {
  if (!current) return true;
  const nextUnsaved = next.source === 'local' && next.synced === false && next.updatedAt > 0;
  const curUnsaved = current.source === 'local' && current.synced === false && current.updatedAt > 0;

  // An un-synced local edit beats an older cloud draft, while a strictly newer submission still wins.
  if (nextUnsaved && current.source === 'cloud') {
    return next.updatedAt >= current.updatedAt;
  }
  if (curUnsaved && next.source === 'cloud') {
    return next.updatedAt > current.updatedAt;
  }
  if (next.updatedAt !== current.updatedAt) {
    return next.updatedAt > current.updatedAt;
  }
  if (nextUnsaved !== curUnsaved) return nextUnsaved;
  return SOURCE_PRIORITY[next.source] > SOURCE_PRIORITY[current.source];
};

const isStarterNormalizedMatch = (code: string, starter: string): boolean =>
  Boolean(starter) && code.trim() === starter.trim();

export interface ResolveLatestCodeParams<T> {
  problem: T;
  languages: readonly string[];
  explicitLang?: string;
  savedLastLang?: string | null;
  fallbackLang?: string;
  localDraftsByLang: Record<string, StoredDraft | null>;
  cloudDraft?: CodeDraftDto | null;
  submissions: readonly SubmissionRecordDto[];
  getStarterTemplate: (problem: T, lang: string) => string;
  isInvalidTemplate?: (code: string, problem: T, lang: string) => boolean;
  onPurgeInvalidLocal?: (lang: string) => void;
  onPurgeInvalidCloud?: (lang: string) => void;
}

/**
 * Resolves the latest valid code and language for a problem by comparing timestamps
 * across local drafts, cloud drafts, and submission history.
 */
export function resolveLatestProblemCode<T>({
  problem,
  languages,
  explicitLang,
  savedLastLang,
  fallbackLang,
  localDraftsByLang,
  cloudDraft,
  submissions,
  getStarterTemplate,
  isInvalidTemplate,
  onPurgeInvalidLocal,
  onPurgeInvalidCloud,
}: ResolveLatestCodeParams<T>): ResolvedCodeResult {
  const isAcceptable = (codeStr: string | null | undefined, lang: string): codeStr is string =>
    Boolean(codeStr?.trim()) &&
    !isGenericDummyTemplate(codeStr) &&
    !isInvalidTemplate?.(codeStr as string, problem, lang);

  const canonicalLang = (raw?: string | null): string => {
    if (!raw) return '';
    const lower = raw.toLowerCase();
    return languages.find((l) => l.toLowerCase() === lower) || raw;
  };

  let best: CodeCandidate | null = null;
  const offer = (candidate: CodeCandidate) => {
    if (isBetterCandidate(candidate, best)) best = candidate;
  };

  const targetLangFilter = explicitLang ? canonicalLang(explicitLang) : null;
  const localEntries = targetLangFilter
    ? [[targetLangFilter, localDraftsByLang[targetLangFilter] || null] as const]
    : Object.entries(localDraftsByLang);

  for (const [lang, stored] of localEntries) {
    if (!stored) continue;
    const starter = getStarterTemplate(problem, lang);
    const isUneditedLegacy = stored.updatedAt === 0 && isStarterNormalizedMatch(stored.code, starter);
    if (isUneditedLegacy || !isAcceptable(stored.code, lang)) {
      onPurgeInvalidLocal?.(lang);
      continue;
    }
    offer({
      language: lang,
      code: stored.code,
      updatedAt: stored.updatedAt,
      source: 'local',
      synced: stored.synced,
    });
  }

  if (cloudDraft?.code?.trim()) {
    const cloudLang = canonicalLang(cloudDraft.language || targetLangFilter || fallbackLang || languages[0] || 'Java');
    const matchesTarget = !targetLangFilter || cloudLang.toLowerCase() === targetLangFilter.toLowerCase();
    if (matchesTarget) {
      if (isAcceptable(cloudDraft.code, cloudLang)) {
        offer({
          language: cloudLang,
          code: cloudDraft.code,
          updatedAt: parseTimestampMs(cloudDraft.updatedAt),
          source: 'cloud',
        });
      } else {
        onPurgeInvalidCloud?.(cloudLang);
      }
    }
  }

  for (const sub of submissions) {
    const subLang = canonicalLang(sub.language || targetLangFilter || fallbackLang || languages[0] || 'Java');
    if (targetLangFilter && subLang.toLowerCase() !== targetLangFilter.toLowerCase()) continue;
    if (!isAcceptable(sub.code, subLang)) continue;
    offer({
      language: subLang,
      code: sub.code,
      updatedAt: parseTimestampMs(sub.submittedAt),
      source: 'submission',
    });
  }

  if (best) {
    const chosen: CodeCandidate = best;
    return { language: chosen.language, code: chosen.code, source: chosen.source };
  }

  const resolvedLang = targetLangFilter || canonicalLang(savedLastLang) || fallbackLang || languages[0] || 'Java';
  return {
    language: resolvedLang,
    code: getStarterTemplate(problem, resolvedLang),
    source: 'starter',
  };
}
