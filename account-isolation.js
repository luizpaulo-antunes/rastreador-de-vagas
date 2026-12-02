function isRecord(value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function normalizeJson(value, seen = new WeakSet()) {
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return value;
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (Array.isArray(value)) {
    return value.map(item => {
      if (item === undefined || typeof item === 'function' || typeof item === 'symbol') return null;
      return normalizeJson(item, seen);
    });
  }
  if (!isRecord(value)) return undefined;
  if (seen.has(value)) throw new TypeError('Não é possível comparar um payload JSON circular.');

  seen.add(value);
  const normalized = {};
  for (const key of Object.keys(value).sort()) {
    const item = value[key];
    if (item === undefined || typeof item === 'function' || typeof item === 'symbol') continue;
    normalized[key] = normalizeJson(item, seen);
  }
  seen.delete(value);
  return normalized;
}

function payloadKey(value) {
  if (!isRecord(value)) return null;
  return JSON.stringify(normalizeJson(value));
}

function shortFingerprint(canonicalPayload) {
  let hash = 0xcbf29ce484222325n;
  const prime = 0x100000001b3n;
  const mask = 0xffffffffffffffffn;
  for (let index = 0; index < canonicalPayload.length; index += 1) {
    hash ^= BigInt(canonicalPayload.charCodeAt(index));
    hash = (hash * prime) & mask;
  }
  return `fnv1a64:${hash.toString(16).padStart(16, '0')}:${canonicalPayload.length}`;
}

function validId(value) {
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}

/**
 * Finds only exact legacy copies. A row is considered contaminated when its
 * database id matches a legacy record id or its complete JSON payload is
 * byte-equivalent after object keys are sorted. The fingerprint is diagnostic;
 * matching always compares the canonical payload too, so a hash collision
 * cannot classify a row as contaminated.
 */
export function findLegacyContamination({legacyRecords = [], cloudRows = [], targetUserId = null} = {}) {
  const legacyById = new Map();
  const legacyByPayload = new Map();

  for (let index = 0; index < legacyRecords.length; index += 1) {
    const record = legacyRecords[index];
    if (!isRecord(record)) continue;

    const id = validId(record.id);
    if (id) {
      const matches = legacyById.get(id) || [];
      matches.push(index);
      legacyById.set(id, matches);
    }

    const canonicalPayload = payloadKey(record);
    if (canonicalPayload === null) continue;
    const matches = legacyByPayload.get(canonicalPayload) || [];
    matches.push(index);
    legacyByPayload.set(canonicalPayload, matches);
  }

  const matches = [];
  for (let cloudIndex = 0; cloudIndex < cloudRows.length; cloudIndex += 1) {
    const row = cloudRows[cloudIndex];
    if (!isRecord(row)) continue;
    if (targetUserId !== null && row.user_id !== targetUserId) continue;

    const id = validId(row.id);
    const payload = isRecord(row.payload) ? row.payload : null;
    const canonicalPayload = payloadKey(payload);
    const idMatches = id ? (legacyById.get(id) || []) : [];
    const payloadMatches = canonicalPayload === null ? [] : (legacyByPayload.get(canonicalPayload) || []);
    if (!idMatches.length && !payloadMatches.length) continue;

    const legacyIndexes = [...new Set([...idMatches, ...payloadMatches])].sort((a, b) => a - b);
    const legacyIds = legacyIndexes.map(index => validId(legacyRecords[index]?.id)).filter(Boolean);
    const sameId = idMatches.length > 0;
    const samePayload = payloadMatches.length > 0;
    matches.push({
      id,
      cloudIndex,
      reason: sameId && samePayload ? 'same-id-and-payload' : sameId ? 'same-id' : 'same-payload',
      sameId,
      samePayload,
      legacyIndexes,
      legacyIds: [...new Set(legacyIds)],
      fingerprint: canonicalPayload === null ? null : shortFingerprint(canonicalPayload)
    });
  }

  return matches;
}

export function contaminatedCloudIds(input = {}) {
  return [...new Set(findLegacyContamination(input).map(match => match.id).filter(Boolean))];
}

export function partitionCloudRows(input = {}) {
  const cloudRows = Array.isArray(input.cloudRows) ? input.cloudRows : [];
  const matches = findLegacyContamination({...input, cloudRows});
  const contaminatedIndexes = new Set(matches.map(match => match.cloudIndex));
  return {
    matches,
    contaminatedIds: [...new Set(matches.map(match => match.id).filter(Boolean))],
    contaminatedRows: cloudRows.filter((_, index) => contaminatedIndexes.has(index)),
    cleanRows: cloudRows.filter((_, index) => !contaminatedIndexes.has(index))
  };
}

export function purgeLegacyLocalState({records = [], outbox = [], legacyRecords = []} = {}) {
  const legacyIds = new Set(
    (Array.isArray(legacyRecords) ? legacyRecords : [])
      .map(record => validId(record?.id))
      .filter(Boolean)
  );
  const sourceRecords = Array.isArray(records) ? records : [];
  const sourceOutbox = Array.isArray(outbox) ? outbox : [];
  if (!legacyIds.size) return {records: [...sourceRecords], outbox: [...sourceOutbox], removedIds: []};

  const removedIds = new Set();
  const cleanRecords = sourceRecords.filter(record => {
    const id = validId(record?.id);
    if (!id || !legacyIds.has(id)) return true;
    removedIds.add(id);
    return false;
  });
  const cleanOutbox = sourceOutbox.filter(mutation => {
    const id = validId(mutation?.id);
    if (!id || !legacyIds.has(id)) return true;
    removedIds.add(id);
    return false;
  });
  return {records: cleanRecords, outbox: cleanOutbox, removedIds: [...removedIds]};
}
