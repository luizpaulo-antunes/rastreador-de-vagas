const RECORDS_PREFIX = 'minhasVagas.records.v3';
const OUTBOX_PREFIX = 'minhasVagas.outbox.v3';
const ANALYSIS_DRAFT_PREFIX = 'minhasVagas.analysisDraft.v2';
const PROFILE_PREFIX = 'minhasVagas.profile.v1';
const LEGACY_RECORDS_KEYS = ['minhasVagas.records.v2', 'pipelineVagasLuizV1'];
const LEGACY_OUTBOX_KEY = 'minhasVagas.outbox.v2';
const LEGACY_ANALYSIS_DRAFT_KEY = 'minhasVagas.analysisDraft.v1';
const LEGACY_RECORD_IDS_KEY = 'minhasVagas.legacyOwnerRecordIds.v1';
const LEGACY_OWNER_USER_ID_KEY = 'minhasVagas.legacyOwnerUserId.v1';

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
    analysisDraft: `${ANALYSIS_DRAFT_PREFIX}.${scope}`,
    profile: `${PROFILE_PREFIX}.${scope}`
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

export function createUserStorage({storage, normalizeRecord = value => value, initialRecords = [], legacyOwnerEmail = ''}) {
  if (!storage) throw new TypeError('Um armazenamento local é obrigatório.');
  // `undefined` means that authentication has not been resolved yet. This is
  // intentionally different from the signed-out (anonymous) `null` scope.
  let activeUserId;
  const normalizedLegacyOwnerEmail = String(legacyOwnerEmail).trim().toLowerCase();

  function normalizeRecords(value) {
    return Array.isArray(value) ? value.map(normalizeRecord).filter(Boolean) : [];
  }

  function deletionPrefix(userId = activeUserId) {
    return `minhasVagas.pendingDelete.v1.${scopeFor(userId)}.`;
  }

  function deletedIdForKey(key, userId = activeUserId) {
    const prefix = deletionPrefix(userId);
    return key?.startsWith(prefix) ? key.slice(prefix.length) : '';
  }

  function readSnapshot(userId = activeUserId) {
    const keys = userStorageKeys(userId);
    const savedOutbox = parseJson(storage, keys.outbox, []);
    const outbox = Array.isArray(savedOutbox) ? savedOutbox : [];
    const pending = new Set(outbox.filter(item => item.op === 'delete').map(item => item.id));
    for (let index = 0; index < storage.length; index++) {
      const id = deletedIdForKey(storage.key(index), userId);
      if (id) pending.add(id);
    }
    return {
      records: normalizeRecords(parseJson(storage, keys.records, [])).filter(record => !pending.has(record.id)),
      outbox: [...outbox.filter(item => !pending.has(item.id)), ...Array.from(pending, id => ({op: 'delete', id}))],
      analysisDraft: parseJson(storage, keys.analysisDraft, {}) || {},
      profile: parseJson(storage, keys.profile, null) || null
    };
  }

  function writeSnapshot(userId, snapshot) {
    const keys = userStorageKeys(userId);
    const recordsWritten = writeJson(storage, keys.records, normalizeRecords(snapshot.records));
    const outboxWritten = writeJson(storage, keys.outbox, Array.isArray(snapshot.outbox) ? snapshot.outbox : []);
    const draftWritten = writeJson(storage, keys.analysisDraft, snapshot.analysisDraft && typeof snapshot.analysisDraft === 'object' ? snapshot.analysisDraft : {});
    const profileWritten = writeJson(storage, keys.profile, snapshot.profile && typeof snapshot.profile === 'object' ? snapshot.profile : null);
    return recordsWritten && outboxWritten && draftWritten && profileWritten;
  }

  function legacySnapshot() {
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
      analysisDraft: parseJson(storage, LEGACY_ANALYSIS_DRAFT_KEY, {}),
      profile: null
    };
    if (!Array.isArray(snapshot.outbox)) snapshot.outbox = [];
    return snapshot;
  }

  function claimLegacyData(account) {
    if (!account?.id || !normalizedLegacyOwnerEmail) return;
    const accountEmail = String(account.email || '').trim().toLowerCase();
    if (accountEmail !== normalizedLegacyOwnerEmail) return;

    const anonymous = readSnapshot(null);
    const legacy = legacySnapshot();
    const target = readSnapshot(account.id);
    const claimed = {
      records: mergeRecords(mergeRecords(target.records, anonymous.records), legacy.records),
      outbox: mergeOutbox(mergeOutbox(target.outbox, anonymous.outbox), legacy.outbox),
      analysisDraft: Object.keys(target.analysisDraft || {}).length
        ? target.analysisDraft
        : Object.keys(anonymous.analysisDraft || {}).length
          ? anonymous.analysisDraft
          : legacy.analysisDraft,
      profile: target.profile || anonymous.profile || null
    };
    // Unqueued local jobs from the initial migration are new writes, unlike a
    // normal account cache that may still contain jobs deleted on another device.
    const existingIds = new Set([...target.records, ...claimed.outbox].map(item => item.id));
    for (const record of claimed.records) {
      if (!existingIds.has(record.id)) claimed.outbox.push({op: 'upsert', id: record.id, record});
    }
    if (!writeSnapshot(account.id, claimed)) return;
    writeJson(storage, LEGACY_RECORD_IDS_KEY, claimed.records.map(record => record?.id).filter(Boolean));
    try { storage.setItem(LEGACY_OWNER_USER_ID_KEY, account.id); } catch { /* O namespace por usuário continua isolado. */ }
    for (const mutation of anonymous.outbox) {
      if (mutation.op === 'delete') storage.removeItem(deletionPrefix(null) + mutation.id);
    }
    writeSnapshot(null, {records: [], outbox: [], analysisDraft: {}, profile: null});
    try {
      for (const key of [...LEGACY_RECORDS_KEYS, LEGACY_OUTBOX_KEY, LEGACY_ANALYSIS_DRAFT_KEY]) storage.removeItem(key);
    } catch {
      // A cópia no espaço do proprietário já está segura; a remoção é apenas limpeza.
    }
  }

  return {
    deletedIdForKey,
    rememberDeletion(id) {
      return writeJson(storage, deletionPrefix() + id, true);
    },
    forgetDeletion(id, userId = activeUserId) {
      storage.removeItem(deletionPrefix(userId) + id);
    },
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
    saveProfile(profile) {
      return writeJson(storage, userStorageKeys(activeUserId).profile, profile && typeof profile === 'object' ? profile : null);
    },
    legacyRecords() {
      const legacy = legacySnapshot().records;
      const ids = parseJson(storage, LEGACY_RECORD_IDS_KEY, []);
      return mergeRecords(
        Array.isArray(ids) ? ids.filter(Boolean).map(id => ({id})) : [],
        legacy
      );
    },
    isLegacyOwnerUser(userId) {
      try { return Boolean(userId) && storage.getItem(LEGACY_OWNER_USER_ID_KEY) === userId; }
      catch { return false; }
    },
    switchUser(nextAccount) {
      const account = nextAccount?.id ? {id: nextAccount.id, email: nextAccount.email || ''} : null;
      const normalizedUserId = account?.id || null;
      if (normalizedUserId === activeUserId) return readSnapshot();
      if (account) claimLegacyData(account);
      activeUserId = normalizedUserId;
      return readSnapshot();
    }
  };
}
