import {applyPostingCheck, canCheckPosting, reconcilePostingClosure} from './posting-check.js?v=64';
import {mergeProcessHistory} from './job-results.js?v=63';

// A deleted row retains only its identity. Even an offline edit queued before
// deletion can then distinguish this ID from a job that has never been saved.
export async function deleteCloudJob(client, userId, id) {
  return client.from('job_applications').upsert({
    id, user_id: userId, payload: {deleted: true}, updated_at: new Date().toISOString()
  }, {onConflict: 'id'});
}

export async function saveCloudJob(client, mutation, userId, isCurrent) {
  const {record} = mutation;
  const jobs = client.from('job_applications');
  for (let attempt = 0; attempt < 3; attempt++) {
    const {data: current, error: readError} = await jobs.select('payload,updated_at')
      .eq('user_id', userId).eq('id', record.id).maybeSingle();
    if (readError || !isCurrent()) return {error: readError || new Error('Account changed')};
    if (current?.payload?.deleted === true && !mutation.restore) return {deleted: true};
    if (mutation.reviewDiscoveryOnly && current?.payload) return {payload: current.payload};
    let payload = mutation.reviewReplyOnly && current?.payload
      ? mergeProcessHistory(current.payload, record)
      : mergeProcessHistory(record, current?.payload);
    if (mutation.postingCheckOnly && current?.payload) {
      const latest = current.payload;
      const check = record.postingCheck;
      if (!canCheckPosting(latest) || latest.jobLink !== check.link || latest.postingCheck?.at > check.at) return {payload: latest};
      if (latest.postingCheck?.at === check.at) {
        payload = reconcilePostingClosure(latest);
        if (payload === latest) return {payload: latest};
      } else {
        payload = applyPostingCheck(latest, check.state, check.at, check.reason);
      }
    }
    const updateTime = Math.max(Date.now(), current ? Date.parse(current.updated_at) + 1 : 0);
    const row = {id: record.id, user_id: userId, payload, updated_at: new Date(updateTime).toISOString()};
    if (!current) {
      const {error} = await jobs.insert(row);
      if (!error || error.code !== '23505') return {payload, error};
    } else {
      const {data, error} = await jobs.update(row).eq('user_id', userId).eq('id', record.id)
        .eq('updated_at', current.updated_at).select('id');
      if (error || data?.length) return {payload, error};
    }
  }
  return {error: new Error('Concurrent application changes')};
}

export async function readCloudJobs(client, userId, isCurrent) {
  const rows = [];
  let after = '';
  while (isCurrent()) {
    let query = client.from('job_applications').select('id,user_id,payload,updated_at')
      .eq('user_id', userId).order('id').limit(500);
    if (after) query = query.gt('id', after);
    const {data, error} = await query;
    if (error) throw error;
    if (!data.length) return rows;
    rows.push(...data);
    after = data.at(-1).id;
  }
  throw new Error('Account changed');
}

export function reconcileCloudJobs(localRecords, cloudRows, outbox) {
  const local = new Map(localRecords.map(record => [record.id, record]));
  const pending = new Map(outbox.map(mutation => [mutation.id, mutation]));
  const records = new Map();
  const repairs = [];

  for (const row of cloudRows) {
    const mutation = pending.get(row.id);
    if (mutation?.op === 'delete') continue;
    if (row.payload?.deleted === true) {
      if (!mutation?.restore) pending.delete(row.id);
      continue;
    }
    const remote = {...row.payload, id: row.id, updatedAt: row.updated_at};
    const cached = local.get(row.id);
    const preferred = cached && Date.parse(cached.updatedAt) > Date.parse(remote.updatedAt) ? cached : remote;
    const combined = mergeProcessHistory(preferred, preferred === remote ? cached : remote);
    records.set(row.id, combined);
    if (!mutation && mergeProcessHistory(remote, combined) !== remote) repairs.push(combined);
  }
  // Only explicit offline writes can introduce a job missing from the server.
  for (const mutation of pending.values()) {
    if (mutation.op === 'upsert' && mutation.record) records.set(mutation.id, mergeProcessHistory(mutation.record, records.get(mutation.id)));
  }
  return {records: [...records.values()], repairs};
}
