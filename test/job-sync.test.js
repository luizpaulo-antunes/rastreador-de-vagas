import assert from 'node:assert/strict';
import test from 'node:test';
import {deleteCloudJob, readCloudJobs, reconcileCloudJobs, saveCloudJob} from '../job-sync.js';

const owner = 'user-a';
const active = () => true;
const job = id => ({id, company: 'Entrustir', role: 'QA', updatedAt: '2026-12-01T12:00:00Z'});
const row = record => ({id: record.id, user_id: owner, updated_at: record.updatedAt, payload: record});

test('excluir durante a leitura da nuvem ou repetir a sincronização preserva somente a outra cópia', () => {
  const [older, keep] = ['a', 'b'].map(job);
  const stale = [row(older), row(keep)];
  const deletion = [{op: 'delete', id: older.id}];
  assert.deepEqual(reconcileCloudJobs([keep], stale, deletion), {records: [keep], repairs: []});
  const confirmed = [{...row(older), payload: {deleted: true}}, row(keep)];
  for (const rows of [confirmed, [row(keep)]]) {
    assert.deepEqual(reconcileCloudJobs([older, keep], rows, []), {records: [keep], repairs: []});
  }
  const edit = {op: 'upsert', id: older.id, record: older};
  assert.deepEqual(reconcileCloudJobs([older, keep], confirmed, [edit]).records, [keep]);
  assert.deepEqual(reconcileCloudJobs([older], [], [edit]).records, [older]);
});

test('um edit offline e uma edição concorrente respeitam a exclusão confirmada no servidor', async () => {
  let stored = row(job('a'));
  let conflict = true;
  const jobs = {
    select() { return this; },
    eq() { return this; },
    maybeSingle() { return {data: stored}; },
    upsert(value) { stored = value; return {error: null}; },
    update() {
      return {
        eq() { return this; },
        async select() {
          if (conflict) {
            conflict = false;
            await deleteCloudJob(client, owner, 'a');
          }
          return {data: []};
        }
      };
    }
  };
  const client = {from: () => jobs};
  const mutation = {op: 'upsert', id: 'a', record: job('a')};
  assert.deepEqual(await saveCloudJob(client, mutation, owner, active), {deleted: true});
  assert.deepEqual(stored.payload, {deleted: true});
  assert.equal(stored.user_id, owner);
  assert.equal(stored.id, 'a');
  assert.deepEqual(await saveCloudJob(client, mutation, owner, active), {deleted: true});
});

test('leitura busca todas as páginas inclusive quando o servidor limita o tamanho da resposta', async () => {
  const rows = ['a', 'b', 'c'].map(id => row(job(id)));
  const client = {from() {
    let after = '';
    return {
      select() { return this; },
      eq(field, value) { assert.equal(field, 'user_id'); assert.equal(value, owner); return this; },
      order() { return this; }, limit() { return this; },
      gt(field, value) { assert.equal(field, 'id'); after = value; return this; },
      then(resolve) { resolve({data: rows.filter(item => item.id > after).slice(0, 1)}); }
    };
  }};
  assert.deepEqual(await readCloudJobs(client, owner, active), rows);
});

test('verificação manual registra a etapa anterior e preserva as notas mais recentes na nuvem', async () => {
  const jobLink = 'https://example.com/jobs/1';
  const latest = {...job('a'), jobLink, status: 'Avaliando', notes: 'Revisar requisitos'};
  const table = {
    select() {return this;}, eq() {return this;}, maybeSingle() {return {data: row(latest)};},
    update() {return {eq() {return this;}, select() {return {data: [{id:'a'}]};}};}
  };
  const record = {...latest, notes: '', status: 'Vaga encerrada', postingCheck: {state:'closed', at:'2026-12-22T12:00:00Z', link:jobLink}};
  const {payload} = await saveCloudJob({from:()=>table}, {op:'upsert', record, postingCheckOnly:true}, owner, active);
  assert.equal(payload.status, 'Vaga encerrada');
  assert.equal(payload.postingHistory.at(-1).from, 'Avaliando');
  assert.equal(payload.notes, 'Revisar requisitos');
  assert.equal(payload.postingCheck.state, 'closed');
  latest.status = 'Entrevista RH';
  table.update = () => assert.fail('A candidatura enviada em outro aparelho deve ser preservada');
  const skipped = await saveCloudJob({from:()=>table}, {op:'upsert', record, postingCheckOnly:true}, owner, active);
  assert.equal(skipped.payload, latest);
});
