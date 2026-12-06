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

  const [editorState, setEditorState] = useState<{
    itemId: string;
    language: string;
    code: string;
  }>(() => ({
    itemId: '',
    language: (() => {
      try {
        return localStorage.getItem(globalLangKey) || defaultLanguage;
      } catch {
        return defaultLanguage;
      }
    })(),
    code: '',
  }));

  const [explicitLangState, setExplicitLangState] = useState<{ itemId: string; lang: string } | null>(null);
  const [memDrafts, setMemDrafts] = useState<Record<string, StoredDraft>>({});
  const codeDraftsRef = useRef<Record<string, StoredDraft>>({});
  const getStarterRef = useRef(getStarterTemplate);
  useEffect(() => {
    getStarterRef.current = getStarterTemplate;
  }, [getStarterTemplate]);

  const itemId = item?.id || '';
  const explicitLang = explicitLangState?.itemId === itemId ? explicitLangState.lang : undefined;

  const syncResolved = (() => {
    if (!item) {
      return { language: editorState.language, code: '', source: 'starter' as const };
    }
    const itemSubs = submissions.filter((s) => !s.problemId || s.problemId === itemId);
    const savedLastLang = readScopedLastLang(storageScope, userPrefix, allowLegacy, itemId);
    const localDraftsByLang: Record<string, StoredDraft | null> = {};
    const langs = explicitLang ? [explicitLang] : supportedLanguages;
    for (const lang of langs) {
      const mem = memDrafts[`${itemId}:${lang}`] || null;
      const stored = readScopedStoredDraft(storageScope, userPrefix, allowLegacy, itemId, lang);
      localDraftsByLang[lang] = mem && (!stored || mem.updatedAt >= stored.updatedAt) ? mem : stored;
    }
    return resolveLatestProblemCode({
      problem: item,
      languages: supportedLanguages,
      explicitLang,
      savedLastLang,
      fallbackLang: editorState.language || defaultLanguage,
      localDraftsByLang,
      submissions: itemSubs,
      getStarterTemplate,
      onPurgeInvalidLocal: (lang) => removeDraftKeys(storageScope, userPrefix, itemId, lang),
    });
  })();

  const language = item && editorState.itemId === itemId ? editorState.language : syncResolved.language;
  const code = item && editorState.itemId === itemId ? editorState.code : syncResolved.code;

  const languageRef = useRef(language);
  useEffect(() => {
    languageRef.current = language;
  }, [language]);

  const handleCloudSaved = useCallback(
    (saved: CodeDraftDto) => {
      const mem = codeDraftsRef.current[`${saved.problemId}:${saved.language}`];
      const nextEntry: StoredDraft = {
        code: saved.code,
        updatedAt: parseTimestampMs(saved.updatedAt) || mem?.updatedAt || Date.now(),
        synced: true,
      };
      codeDraftsRef.current[`${saved.problemId}:${saved.language}`] = nextEntry;
      setMemDrafts((prev) => ({ ...prev, [`${saved.problemId}:${saved.language}`]: nextEntry }));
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
  } = useCloudDraftFlush(itemId, language, handleCloudSaved);

  useEffect(() => {
    syncActiveEditor(itemId, language);
  }, [itemId, language, syncActiveEditor]);

  useEffect(() => {
    if (!item || !itemId) return;
    let subscribed = true;
    const itemSubs = submissions.filter((s) => !s.problemId || s.problemId === itemId);
    const savedLastLang = readScopedLastLang(storageScope, userPrefix, allowLegacy, itemId);
    const langs = explicitLang ? [explicitLang] : supportedLanguages;
    const localDraftsByLang: Record<string, StoredDraft | null> = {};
    for (const lang of langs) {
      const mem = codeDraftsRef.current[`${itemId}:${lang}`] || null;
      const stored = readScopedStoredDraft(storageScope, userPrefix, allowLegacy, itemId, lang);
      localDraftsByLang[lang] = mem && (!stored || mem.updatedAt >= stored.updatedAt) ? mem : stored;
    }

    api
      .getCodeDraft(itemId, explicitLang)
      .then((cloudDraft) => {
        if (!subscribed || activeEditorRef.current.problemId !== itemId || hasEditedCurrentRef.current) {
          return;
        }
        if (explicitLang && activeEditorRef.current.language !== explicitLang) {
          return;
        }
        if (!cloudDraft?.code?.trim()) return;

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

        syncActiveEditor(itemId, resolved.language);
        setEditorState({ itemId, language: resolved.language, code: resolved.code });
        setEditorSaveStatus('Saved');

        if (resolved.source === 'cloud') {
          const syncedEntry: StoredDraft = {
            code: resolved.code,
            updatedAt: parseTimestampMs(cloudDraft.updatedAt) || Date.now(),
            synced: true,
          };
          codeDraftsRef.current[`${itemId}:${resolved.language}`] = syncedEntry;
          setMemDrafts((prev) => ({ ...prev, [`${itemId}:${resolved.language}`]: syncedEntry }));
          writeStoredDraft(getDraftKey(itemId, resolved.language), resolved.code, syncedEntry);
        }
      })
      .catch(() => {});

    return () => {
      subscribed = false;
    };
  }, [
    item,
    itemId,
    explicitLang,
    submissions,
    storageScope,
    userPrefix,
    allowLegacy,
    defaultLanguage,
    supportedLanguages,
    getDraftKey,
    syncActiveEditor,
    activeEditorRef,
    hasEditedCurrentRef,
    setEditorSaveStatus,
  ]);

  const handleCodeChange = useCallback(
    (newCode: string) => {
      hasEditedCurrentRef.current = true;
      setEditorState({ itemId, language, code: newCode });
      if (!itemId) return;
      const now = Date.now();
      const entry: StoredDraft = { code: newCode, updatedAt: now, synced: false };
      setEditorSaveStatus('Saving...');
      codeDraftsRef.current[`${itemId}:${language}`] = entry;
      setMemDrafts((prev) => ({ ...prev, [`${itemId}:${language}`]: entry }));
      writeStoredDraft(getDraftKey(itemId, language), newCode, { updatedAt: now, synced: false });
      safeStorageSet(getLangKey(itemId), language);
      if (!userId) {
        writeStoredDraft(getLegacyKey(itemId, language), newCode, { updatedAt: now, synced: false });
        safeStorageSet(getLegacyLangKey(storageScope, itemId), language);
      }
      scheduleDraftSave(itemId, language, newCode);
    },
    [itemId, language, userId, storageScope, getDraftKey, getLangKey, getLegacyKey, scheduleDraftSave, hasEditedCurrentRef, setEditorSaveStatus]
  );

  const handleLanguageChange = useCallback(
    (newLang: string) => {
      if (item && code && hasEditedCurrentRef.current && !isGenericDummyTemplate(code)) {
        const now = Date.now();
        const entry: StoredDraft = { code, updatedAt: now, synced: false };
        codeDraftsRef.current[`${item.id}:${language}`] = entry;
        setMemDrafts((prev) => ({ ...prev, [`${item.id}:${language}`]: entry }));
        writeStoredDraft(getDraftKey(item.id, language), code, { updatedAt: now, synced: false });
        if (!userId) writeStoredDraft(getLegacyKey(item.id, language), code, { updatedAt: now, synced: false });
        pendingDraftRef.current = { problemId: item.id, language, code };
      }
      flushPendingDraft(false);

      hasEditedCurrentRef.current = false;
      setExplicitLangState({ itemId: item?.id || '', lang: newLang });
      syncActiveEditor(item?.id || '', newLang);
      const nextResolved = item
        ? resolveLatestProblemCode({
            problem: item,
            languages: supportedLanguages,
            explicitLang: newLang,
            localDraftsByLang: {
              [newLang]:
                codeDraftsRef.current[`${item.id}:${newLang}`] ||
                readScopedStoredDraft(storageScope, userPrefix, allowLegacy, item.id, newLang),
            },
            submissions: submissions.filter((s) => !s.problemId || s.problemId === item.id),
            getStarterTemplate: (it, lang) => getStarterRef.current(it, lang),
          })
        : { language: newLang, code: '', source: 'starter' as const };
      setEditorState({ itemId: item?.id || '', language: newLang, code: nextResolved.code });
      setEditorSaveStatus('Saved');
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
      userPrefix,
      allowLegacy,
      supportedLanguages,
      submissions,
      storageScope,
      globalLangKey,
      getDraftKey,
      getLegacyKey,
      getLangKey,
      flushPendingDraft,
      syncActiveEditor,
      pendingDraftRef,
      hasEditedCurrentRef,
      setEditorSaveStatus,
    ]
  );

  const handleResetToStarter = useCallback(() => {
    if (!item) return;
    clearPendingDraft(item.id, language);
    hasEditedCurrentRef.current = false;
    const template = getStarterRef.current(item, language);
    setEditorState({ itemId: item.id, language, code: template });
    setEditorSaveStatus('Reset');
    delete codeDraftsRef.current[`${item.id}:${language}`];
    setMemDrafts((prev) => {
      const next = { ...prev };
      delete next[`${item.id}:${language}`];
      return next;
    });
    removeDraftKeys(storageScope, userPrefix, item.id, language);
    api.deleteCodeDraft(item.id, language).catch(() => {});
  }, [item, language, storageScope, userPrefix, clearPendingDraft, hasEditedCurrentRef, setEditorSaveStatus]);

  const handleRestoreCode = useCallback(
    (restoredCode: string, restoredLang?: string) => {
      const targetLang = restoredLang || language;
      if (restoredLang && restoredLang !== language) {
        setExplicitLangState({ itemId: item?.id || '', lang: restoredLang });
        safeStorageSet(globalLangKey, restoredLang);
      }
      hasEditedCurrentRef.current = false;
      setEditorState({ itemId: item?.id || '', language: targetLang, code: restoredCode });
      setEditorSaveStatus('Saving...');
      if (item) {
        const now = Date.now();
        const entry: StoredDraft = { code: restoredCode, updatedAt: now, synced: false };
        codeDraftsRef.current[`${item.id}:${targetLang}`] = entry;
        setMemDrafts((prev) => ({ ...prev, [`${item.id}:${targetLang}`]: entry }));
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
