const RECORDS_PREFIX = 'minhasVagas.records.v3';
const OUTBOX_PREFIX = 'minhasVagas.outbox.v3';
const ANALYSIS_DRAFT_PREFIX = 'minhasVagas.analysisDraft.v2';
const LEGACY_RECORDS_KEYS = ['minhasVagas.records.v2', 'pipelineVagasLuizV1'];
const LEGACY_OUTBOX_KEY = 'minhasVagas.outbox.v2';
const LEGACY_ANALYSIS_DRAFT_KEY = 'minhasVagas.analysisDraft.v1';

function parseJson(storage, key, fallback) {
  try {
    const raw = storage.getItem(key);
    return raw === null ? fallback : JSON.parse(raw);
  } catch {
    return fallback;
  }
}

function writeJson(storage, key, value) {
  try {
    storage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

function scopeFor(userId) {
  return userId ? `user.${userId}` : 'anonymous';
}

export function userStorageKeys(userId = null) {
  const scope = scopeFor(userId);
  return {
    records: `${RECORDS_PREFIX}.${scope}`,
    outbox: `${OUTBOX_PREFIX}.${scope}`,
    analysisDraft: `${ANALYSIS_DRAFT_PREFIX}.${scope}`
  };
}

function newerRecord(first, second) {
  const firstTime = new Date(first?.updatedAt || 0).getTime();
  const secondTime = new Date(second?.updatedAt || 0).getTime();
  return secondTime >= firstTime ? second : first;
}

function mergeRecords(existing, incoming) {
  const merged = new Map();
  for (const record of [...existing, ...incoming]) {
    if (!record?.id) continue;
    merged.set(record.id, merged.has(record.id) ? newerRecord(merged.get(record.id), record) : record);
  }
  return [...merged.values()];
}

function mergeOutbox(existing, incoming) {
  const merged = new Map();
  for (const mutation of [...existing, ...incoming]) {
    if (!mutation?.id) continue;
    merged.set(mutation.id, mutation);
  }
  return [...merged.values()];
}

export function createUserStorage({storage, normalizeRecord = value => value, initialRecords = []}) {
  if (!storage) throw new TypeError('Um armazenamento local é obrigatório.');
  let activeUserId = null;

  function normalizeRecords(value) {
    return Array.isArray(value) ? value.map(normalizeRecord).filter(Boolean) : [];
  }

  function readSnapshot(userId = activeUserId) {
    const keys = userStorageKeys(userId);
    const savedOutbox = parseJson(storage, keys.outbox, []);
    return {
      records: normalizeRecords(parseJson(storage, keys.records, [])),
      outbox: Array.isArray(savedOutbox) ? savedOutbox : [],
      analysisDraft: parseJson(storage, keys.analysisDraft, {}) || {}
    };
  }

  function writeSnapshot(userId, snapshot) {
    const keys = userStorageKeys(userId);
    const recordsWritten = writeJson(storage, keys.records, normalizeRecords(snapshot.records));
    const outboxWritten = writeJson(storage, keys.outbox, Array.isArray(snapshot.outbox) ? snapshot.outbox : []);
    const draftWritten = writeJson(storage, keys.analysisDraft, snapshot.analysisDraft && typeof snapshot.analysisDraft === 'object' ? snapshot.analysisDraft : {});
    return recordsWritten && outboxWritten && draftWritten;
  }

  function migrateLegacyToAnonymous() {
    const anonymousKeys = userStorageKeys(null);
    if (storage.getItem(anonymousKeys.records) !== null || storage.getItem(anonymousKeys.outbox) !== null || storage.getItem(anonymousKeys.analysisDraft) !== null) return;
    let legacyRecords = null;
    for (const key of LEGACY_RECORDS_KEYS) {
      const candidate = parseJson(storage, key, null);
      if (Array.isArray(candidate)) {
        legacyRecords = candidate;
        break;
      }
    }
    const snapshot = {
      records: normalizeRecords(legacyRecords ?? initialRecords),
      outbox: parseJson(storage, LEGACY_OUTBOX_KEY, []),
      analysisDraft: parseJson(storage, LEGACY_ANALYSIS_DRAFT_KEY, {})
    };
    if (!Array.isArray(snapshot.outbox)) snapshot.outbox = [];
    if (!writeSnapshot(null, snapshot)) return;
    try {
      for (const key of [...LEGACY_RECORDS_KEYS, LEGACY_OUTBOX_KEY, LEGACY_ANALYSIS_DRAFT_KEY]) storage.removeItem(key);
    } catch {
      // A cópia versionada já está segura; a remoção é apenas limpeza.
    }
  }

  migrateLegacyToAnonymous();

  return {
    get activeUserId() { return activeUserId; },
    snapshot() { return readSnapshot(); },
    saveRecords(records) {
      return writeJson(storage, userStorageKeys(activeUserId).records, normalizeRecords(records));
    },
    saveOutbox(outbox) {
      return writeJson(storage, userStorageKeys(activeUserId).outbox, Array.isArray(outbox) ? outbox : []);
    },
    saveAnalysisDraft(draft) {
      return writeJson(storage, userStorageKeys(activeUserId).analysisDraft, draft && typeof draft === 'object' ? draft : {});
    },
    switchUser(nextUserId) {
      const normalizedUserId = nextUserId || null;
      if (normalizedUserId === activeUserId) return readSnapshot();
      const previousUserId = activeUserId;
      if (previousUserId === null && normalizedUserId) {
        const anonymous = readSnapshot(null);
        if (anonymous.records.length || anonymous.outbox.length || Object.keys(anonymous.analysisDraft || {}).length) {
          const target = readSnapshot(normalizedUserId);
          const claimed = {
            records: mergeRecords(target.records, anonymous.records),
            outbox: mergeOutbox(target.outbox, anonymous.outbox),
            analysisDraft: Object.keys(target.analysisDraft || {}).length ? target.analysisDraft : anonymous.analysisDraft
          };
          if (writeSnapshot(normalizedUserId, claimed)) writeSnapshot(null, {records: [], outbox: [], analysisDraft: {}});
        }
      }
      activeUserId = normalizedUserId;
      return readSnapshot();
    }
  };
}
