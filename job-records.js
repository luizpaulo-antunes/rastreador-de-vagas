import {mergeProcessHistory} from './job-results.js?v=52';

export function uid() {
  if (crypto.randomUUID) return crypto.randomUUID();
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 15) | 64;
  bytes[8] = (bytes[8] & 63) | 128;
  const hex = Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

function isUuid(value) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value || '');
}

export function normalizeJobRecord(record) {
  if (!record || typeof record !== 'object' || Array.isArray(record)) return null;
  return {
    ...record,
    id: isUuid(record.id) ? record.id : uid(),
    updatedAt: record.updatedAt || new Date().toISOString()
  };
}

export function parseJobBackup(text) {
  const parsed = JSON.parse(text);
  const rows = Array.isArray(parsed) ? parsed : parsed?.records;
  if (!Array.isArray(rows)) throw new Error('Formato inválido');
  return rows.map(row => {
    const record = normalizeJobRecord(row);
    if (!record) throw new Error('Registro inválido');
    return record;
  });
}

export function restoreJobBackup(records, outbox, incoming, {replaceLocal = false} = {}) {
  const byId = new Map((replaceLocal ? [] : records).map(record => [record.id, record]));
  const mutations = new Map(outbox.map(mutation => [mutation.id, mutation]));
  const importedIds = new Set();
  for (const item of incoming) {
    const record = mergeProcessHistory(item, byId.get(item.id));
    byId.set(item.id, record);
    mutations.set(item.id, {op: 'upsert', id: item.id, record, restore: true});
    importedIds.add(item.id);
  }
  return {records: [...byId.values()], outbox: [...mutations.values()], importedIds};
}
