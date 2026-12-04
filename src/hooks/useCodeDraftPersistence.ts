import { useState, useEffect, useRef, useCallback } from 'react';
import api, { CodeDraftDto, SubmissionRecordDto } from '../services/api';
import { safeStorageSet } from '../utils/safeStorage';
import { LEETCODE_LANGUAGES, isGenericDummyTemplate } from '../utils/starterTemplates';
import {
  StoredDraft,
  getScopedDraftKey,
  getLegacyDraftKey,
  getScopedLangKey,
  getLegacyLangKey,
  readScopedStoredDraft,
  readScopedLastLang,
  writeStoredDraft,
  markStoredDraftSynced,
  removeDraftKeys,
  resolveLatestProblemCode,
  parseTimestampMs,
} from '../utils/codeDraftStorage';

export interface PendingDraft {
  problemId: string;
  language: string;
  code: string;
}

const SUPPORTED_LANGUAGES = Object.keys(LEETCODE_LANGUAGES);

export function useCloudDraftFlush(
  initialProblemId: string = '',
  initialLanguage: string = 'Java',
  onDraftSaved?: (saved: CodeDraftDto) => void
) {
  const debouncedTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingDraftRef = useRef<PendingDraft | null>(null);
  const activeEditorRef = useRef<{ problemId: string; language: string }>({
    problemId: initialProblemId,
    language: initialLanguage,
  });
  const hasEditedCurrentRef = useRef<boolean>(false);
  const onDraftSavedRef = useRef(onDraftSaved);
  useEffect(() => {
    onDraftSavedRef.current = onDraftSaved;
  }, [onDraftSaved]);
  const [editorSaveStatus, setEditorSaveStatus] = useState<string>('Saved');

  const syncActiveEditor = useCallback((problemId: string, language: string) => {
    activeEditorRef.current = { problemId, language };
  }, []);

  const flushPendingDraft = useCallback((useKeepalive: boolean = false) => {
    if (debouncedTimerRef.current) {
      clearTimeout(debouncedTimerRef.current);
      debouncedTimerRef.current = null;
    }
    const pending = pendingDraftRef.current;
    if (!pending || !pending.problemId) return;
    pendingDraftRef.current = null;
    api
      .saveCodeDraft(pending.problemId, pending.language, pending.code, useKeepalive)
      .then((saved) => {
        if (saved) onDraftSavedRef.current?.(saved);
        if (
          !useKeepalive &&
          !pendingDraftRef.current &&
          activeEditorRef.current.problemId === pending.problemId
        ) {
          setEditorSaveStatus(saved ? 'Saved' : 'Saved locally');
        }
      })
      .catch(() => {
        if (
          !useKeepalive &&
          !pendingDraftRef.current &&
          activeEditorRef.current.problemId === pending.problemId
        ) {
          setEditorSaveStatus('Saved locally');
        }
      });
  }, []);

  const scheduleDraftSave = useCallback(
    (problemId: string, language: string, code: string, delayMs: number = 600) => {
      pendingDraftRef.current = { problemId, language, code };
      if (debouncedTimerRef.current) clearTimeout(debouncedTimerRef.current);
      debouncedTimerRef.current = setTimeout(() => {
        flushPendingDraft(false);
      }, delayMs);
    },
    [flushPendingDraft]
  );

  const clearPendingDraft = useCallback((problemId?: string, language?: string) => {
    if (debouncedTimerRef.current) {
      clearTimeout(debouncedTimerRef.current);
      debouncedTimerRef.current = null;
    }
    if (
      !problemId ||
      (pendingDraftRef.current?.problemId === problemId &&
        (!language || pendingDraftRef.current?.language === language))
    ) {
      pendingDraftRef.current = null;
    }
  }, []);

  useEffect(() => {
    const onUnload = () => flushPendingDraft(true);
    window.addEventListener('pagehide', onUnload);
    window.addEventListener('beforeunload', onUnload);
    return () => {
      window.removeEventListener('pagehide', onUnload);
      window.removeEventListener('beforeunload', onUnload);
      flushPendingDraft(true);
    };
  }, [flushPendingDraft]);

  return {
    pendingDraftRef,
    activeEditorRef,
    hasEditedCurrentRef,
    editorSaveStatus,
    setEditorSaveStatus,
    syncActiveEditor,
    flushPendingDraft,
    scheduleDraftSave,
    clearPendingDraft,
  };
}

interface UseCodeDraftPersistenceOptions<T extends { id: string }> {
  storageScope: 'systems' | 'db' | 'sysdesign' | 'sdk' | 'general';
  item: T | null;
  userId?: string;
  userPrefix: string;
  submissions: SubmissionRecordDto[];
  getStarterTemplate: (item: T | null, lang: string) => string;
  defaultLanguage?: string;
  supportedLanguages?: string[];
}

export function useCodeDraftPersistence<T extends { id: string }>({
  storageScope,
  item,
  userId,
  userPrefix,
  submissions,
  getStarterTemplate,
  defaultLanguage = 'Java',
  supportedLanguages = SUPPORTED_LANGUAGES,
}: UseCodeDraftPersistenceOptions<T>) {
  const globalLangKey = `learning_${storageScope}_lang`;
  const allowLegacy = !userId;

  const getDraftKey = useCallback(
    (itemId: string, lang: string) => getScopedDraftKey(storageScope, userPrefix, itemId, lang),
    [storageScope, userPrefix]
  );
  const getLegacyKey = useCallback(
    (itemId: string, lang: string) => getLegacyDraftKey(storageScope, itemId, lang),
    [storageScope]
  );
  const getLangKey = useCallback(
    (itemId: string) => getScopedLangKey(storageScope, userPrefix, itemId),
    [storageScope, userPrefix]
  );

  const [language, setLanguage] = useState<string>(() => {
    try {
      return localStorage.getItem(globalLangKey) || defaultLanguage;
    } catch {
      return defaultLanguage;
    }
  });
  const languageRef = useRef(language);
  useEffect(() => {
    languageRef.current = language;
  }, [language]);

  const [code, setCode] = useState<string>('');
  const codeDraftsRef = useRef<Record<string, StoredDraft>>({});
  const getStarterRef = useRef(getStarterTemplate);
  useEffect(() => {
    getStarterRef.current = getStarterTemplate;
  }, [getStarterTemplate]);

  const handleCloudSaved = useCallback(
    (saved: CodeDraftDto) => {
      const mem = codeDraftsRef.current[`${saved.problemId}:${saved.language}`];
      if (mem && mem.code === saved.code) {
        codeDraftsRef.current[`${saved.problemId}:${saved.language}`] = {
          code: saved.code,
          updatedAt: parseTimestampMs(saved.updatedAt) || mem.updatedAt || Date.now(),
          synced: true,
        };
      }
      markStoredDraftSynced(getDraftKey(saved.problemId, saved.language), saved.code, saved.updatedAt);
    },
    [getDraftKey]
  );

  const {
    pendingDraftRef,
    activeEditorRef,
    hasEditedCurrentRef,
    editorSaveStatus,
    setEditorSaveStatus,
    syncActiveEditor,
    flushPendingDraft,
    scheduleDraftSave,
    clearPendingDraft,
  } = useCloudDraftFlush(item?.id || '', language, handleCloudSaved);

  const prevItemIdRef = useRef<string>('');
  const explicitLangRef = useRef<string | null>(null);
  const [langSwitchTick, setLangSwitchTick] = useState<number>(0);

  useEffect(() => {
    syncActiveEditor(item?.id || '', language);
  }, [item?.id, language, syncActiveEditor]);

  const collectLocalDrafts = useCallback(
    (itemId: string, targetLang?: string): Record<string, StoredDraft | null> => {
      const result: Record<string, StoredDraft | null> = {};
      const langs = targetLang ? [targetLang] : supportedLanguages;
      for (const lang of langs) {
        const mem = codeDraftsRef.current[`${itemId}:${lang}`] || null;
        const stored = readScopedStoredDraft(storageScope, userPrefix, allowLegacy, itemId, lang);
        if (mem && (!stored || mem.updatedAt >= stored.updatedAt)) {
          result[lang] = mem;
        } else {
          result[lang] = stored;
        }
      }
      return result;
    },
    [storageScope, userPrefix, allowLegacy, supportedLanguages]
  );

  useEffect(() => {
    if (!item) {
      prevItemIdRef.current = '';
      explicitLangRef.current = null;
      hasEditedCurrentRef.current = false;
      setCode('');
      return;
    }

    const isItemSwitch = prevItemIdRef.current !== item.id;
    if (isItemSwitch) {
      prevItemIdRef.current = item.id;
      explicitLangRef.current = null;
      hasEditedCurrentRef.current = false;
    }

    let subscribed = true;
    const itemId = item.id;
    const explicitLang = explicitLangRef.current || undefined;
    const itemSubs = submissions.filter((s) => !s.problemId || s.problemId === itemId);
    const savedLastLang = readScopedLastLang(storageScope, userPrefix, allowLegacy, itemId);
    const localDraftsByLang = collectLocalDrafts(itemId, explicitLang);

    const applyResolved = (cloudDraft?: CodeDraftDto | null) => {
      const resolved = resolveLatestProblemCode({
        problem: item,
        languages: supportedLanguages,
        explicitLang,
        savedLastLang,
        fallbackLang: languageRef.current || defaultLanguage,
        localDraftsByLang,
        cloudDraft,
        submissions: itemSubs,
        getStarterTemplate: (it, lang) => getStarterRef.current(it, lang),
        onPurgeInvalidLocal: (lang) => {
          delete codeDraftsRef.current[`${itemId}:${lang}`];
          removeDraftKeys(storageScope, userPrefix, itemId, lang);
        },
        onPurgeInvalidCloud: (lang) => {
          api.deleteCodeDraft(itemId, lang).catch(() => {});
        },
      });

      if (resolved.language !== languageRef.current) {
        syncActiveEditor(itemId, resolved.language);
        setLanguage(resolved.language);
      }
      setCode(resolved.code);
      setEditorSaveStatus('Saved');

      if (resolved.source === 'cloud' && cloudDraft) {
        const syncedEntry: StoredDraft = {
          code: resolved.code,
          updatedAt: parseTimestampMs(cloudDraft.updatedAt) || Date.now(),
          synced: true,
        };
        codeDraftsRef.current[`${itemId}:${resolved.language}`] = syncedEntry;
        writeStoredDraft(getDraftKey(itemId, resolved.language), resolved.code, syncedEntry);
      }
    };

    // Show immediate local/submission/starter state while validating against cloud draft
    applyResolved(null);

    api
      .getCodeDraft(itemId, explicitLang)
      .then((cloudDraft) => {
        if (!subscribed || activeEditorRef.current.problemId !== itemId || hasEditedCurrentRef.current) {
          return;
        }
        if (explicitLang && activeEditorRef.current.language !== explicitLang) {
          return;
        }
        if (cloudDraft?.code?.trim()) {
          applyResolved(cloudDraft);
        }
      })
      .catch(() => {});

    return () => {
      subscribed = false;
    };
  }, [
    item,
    langSwitchTick,
    submissions,
    storageScope,
    userPrefix,
    allowLegacy,
    defaultLanguage,
    supportedLanguages,
    collectLocalDrafts,
    getDraftKey,
    syncActiveEditor,
    activeEditorRef,
    hasEditedCurrentRef,
    setEditorSaveStatus,
  ]);

  const handleCodeChange = useCallback(
    (newCode: string) => {
      hasEditedCurrentRef.current = true;
      setCode(newCode);
      if (!item?.id) return;
      const now = Date.now();
      setEditorSaveStatus('Saving...');
      codeDraftsRef.current[`${item.id}:${language}`] = { code: newCode, updatedAt: now, synced: false };
      writeStoredDraft(getDraftKey(item.id, language), newCode, { updatedAt: now, synced: false });
      safeStorageSet(getLangKey(item.id), language);
      if (!userId) {
        writeStoredDraft(getLegacyKey(item.id, language), newCode, { updatedAt: now, synced: false });
        safeStorageSet(getLegacyLangKey(storageScope, item.id), language);
      }
      scheduleDraftSave(item.id, language, newCode);
    },
    [item?.id, language, userId, storageScope, getDraftKey, getLangKey, getLegacyKey, scheduleDraftSave, hasEditedCurrentRef, setEditorSaveStatus]
  );

  const handleLanguageChange = useCallback(
    (newLang: string) => {
      if (item && code && hasEditedCurrentRef.current && !isGenericDummyTemplate(code)) {
        const now = Date.now();
        codeDraftsRef.current[`${item.id}:${language}`] = { code, updatedAt: now, synced: false };
        writeStoredDraft(getDraftKey(item.id, language), code, { updatedAt: now, synced: false });
        if (!userId) writeStoredDraft(getLegacyKey(item.id, language), code, { updatedAt: now, synced: false });
        pendingDraftRef.current = { problemId: item.id, language, code };
      }
      flushPendingDraft(false);

      hasEditedCurrentRef.current = false;
      explicitLangRef.current = newLang;
      syncActiveEditor(item?.id || '', newLang);
      setLanguage(newLang);
      setLangSwitchTick((t) => t + 1);
      safeStorageSet(globalLangKey, newLang);
      if (item) {
        safeStorageSet(getLangKey(item.id), newLang);
        if (!userId) safeStorageSet(getLegacyLangKey(storageScope, item.id), newLang);
      }
    },
    [
      item,
      code,
      language,
      userId,
      storageScope,
      globalLangKey,
      getDraftKey,
      getLegacyKey,
      getLangKey,
      flushPendingDraft,
      syncActiveEditor,
      pendingDraftRef,
      hasEditedCurrentRef,
    ]
  );

  const handleResetToStarter = useCallback(() => {
    if (!item) return;
    clearPendingDraft(item.id, language);
    hasEditedCurrentRef.current = false;
    const template = getStarterRef.current(item, language);
    setCode(template);
    setEditorSaveStatus('Reset');
    delete codeDraftsRef.current[`${item.id}:${language}`];
    removeDraftKeys(storageScope, userPrefix, item.id, language);
    api.deleteCodeDraft(item.id, language).catch(() => {});
  }, [item, language, storageScope, userPrefix, clearPendingDraft, hasEditedCurrentRef, setEditorSaveStatus]);

  const handleRestoreCode = useCallback(
    (restoredCode: string, restoredLang?: string) => {
      const targetLang = restoredLang || language;
      if (restoredLang && restoredLang !== language) {
        explicitLangRef.current = restoredLang;
        setLanguage(restoredLang);
        setLangSwitchTick((t) => t + 1);
        safeStorageSet(globalLangKey, restoredLang);
      }
      hasEditedCurrentRef.current = false;
      setCode(restoredCode);
      setEditorSaveStatus('Saving...');
      if (item) {
        const now = Date.now();
        codeDraftsRef.current[`${item.id}:${targetLang}`] = { code: restoredCode, updatedAt: now, synced: false };
        writeStoredDraft(getDraftKey(item.id, targetLang), restoredCode, { updatedAt: now, synced: false });
        safeStorageSet(getLangKey(item.id), targetLang);
        if (!userId) writeStoredDraft(getLegacyKey(item.id, targetLang), restoredCode, { updatedAt: now, synced: false });
        pendingDraftRef.current = { problemId: item.id, language: targetLang, code: restoredCode };
        flushPendingDraft(false);
      }
    },
    [item, language, userId, globalLangKey, getDraftKey, getLangKey, getLegacyKey, flushPendingDraft, pendingDraftRef, hasEditedCurrentRef, setEditorSaveStatus]
  );

  return {
    language,
    code,
    editorSaveStatus,
    flushPendingDraft,
    handleCodeChange,
    handleLanguageChange,
    handleResetToStarter,
    handleRestoreCode,
  };
}
