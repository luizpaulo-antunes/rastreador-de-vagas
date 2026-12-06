import assert from 'node:assert/strict';
import test from 'node:test';

import {createUserStorage, userStorageKeys} from '../user-storage.js';

class MemoryStorage {
  constructor(entries = {}) { this.values = new Map(Object.entries(entries)); }
  get length() { return this.values.size; }
  key(index) { return [...this.values.keys()][index] ?? null; }
  getItem(key) { return this.values.has(key) ? this.values.get(key) : null; }
  setItem(key, value) { this.values.set(key, String(value)); }
  removeItem(key) { this.values.delete(key); }
}

const userA = '11111111-1111-4111-8111-111111111111';
const userB = '22222222-2222-4222-8222-222222222222';
const ownerEmail = 'luizpaulo.antunes@hotmail.com';
const accountA = {id: userA, email: ownerEmail};
const accountB = {id: userB, email: 'luizpaulo.yamamoto@gmail.com'};

test('somente o proprietário reivindica os dados legados v2', () => {
  const storage = new MemoryStorage({
    'minhasVagas.records.v2': JSON.stringify([{id: 'job-1', company: 'A'}]),
    'minhasVagas.outbox.v2': JSON.stringify([{id: 'job-1', op: 'upsert'}]),
    'minhasVagas.analysisDraft.v1': JSON.stringify({title: 'Privado', description: 'Rascunho do proprietário'})
  });
  const manager = createUserStorage({storage, legacyOwnerEmail: ownerEmail});
  assert.deepEqual(manager.snapshot(), {records: [], outbox: [], analysisDraft: {}, profile: null});

  const otherAccount = manager.switchUser(accountB);
  assert.deepEqual(otherAccount, {records: [], outbox: [], analysisDraft: {}, profile: null});
  assert.notEqual(storage.getItem('minhasVagas.records.v2'), null);

  manager.switchUser(null);
  const signedIn = manager.switchUser({...accountA, email: ' LuizPaulo.Antunes@Hotmail.com '});
  assert.equal(signedIn.records.length, 1);
  assert.equal(signedIn.outbox.length, 1);
  assert.equal(signedIn.analysisDraft.description, 'Rascunho do proprietário');
  manager.switchUser(null);
  assert.deepEqual(manager.snapshot(), {records: [], outbox: [], analysisDraft: {}, profile: null});
  assert.equal(storage.getItem('minhasVagas.records.v2'), null);
  assert.deepEqual(manager.legacyRecords().map(record => record.id), ['job-1']);
});

test('mantém vagas e fila isoladas entre duas contas no mesmo navegador', () => {
  const storage = new MemoryStorage();
  const manager = createUserStorage({storage, legacyOwnerEmail: ownerEmail});
  manager.switchUser(accountA);
  manager.saveRecords([{id: 'a', company: 'Conta A'}]);
  manager.saveOutbox([{id: 'a', op: 'upsert'}]);
  manager.switchUser(null);
  manager.switchUser(accountB);
  assert.deepEqual(manager.snapshot(), {records: [], outbox: [], analysisDraft: {}, profile: null});
  manager.saveRecords([{id: 'b', company: 'Conta B'}]);
  manager.switchUser(accountA);
  assert.deepEqual(manager.snapshot().records.map(item => item.company), ['Conta A']);
  assert.deepEqual(manager.snapshot().outbox.map(item => item.id), ['a']);
});

test('dados anônimos não são assumidos por outra conta', () => {
  const storage = new MemoryStorage();
  const manager = createUserStorage({storage, legacyOwnerEmail: ownerEmail});
  manager.saveRecords([{id: 'local', company: 'Local', updatedAt: '2026-12-01T00:00:00Z'}]);
  assert.equal(manager.switchUser(accountB).records.length, 0);
  manager.switchUser(null);
  assert.equal(manager.switchUser(accountA).records[0].company, 'Local');
});

test('rascunho da análise também fica isolado por conta', () => {
  const storage = new MemoryStorage();
  const manager = createUserStorage({storage, legacyOwnerEmail: ownerEmail});
  manager.saveAnalysisDraft({title: 'Vaga A', description: 'Privado A'});
  assert.equal(manager.switchUser(accountA).analysisDraft.description, 'Privado A');
  manager.saveAnalysisDraft({title: 'Vaga A2', description: 'Atualizado A'});
  manager.switchUser(null);
  manager.switchUser(accountB);
  assert.deepEqual(manager.snapshot().analysisDraft, {});
  manager.switchUser(accountA);
  assert.equal(manager.snapshot().analysisDraft.description, 'Atualizado A');
});

test('perfil derivado do currículo fica isolado por conta', () => {
  const storage = new MemoryStorage();
  const manager = createUserStorage({storage, legacyOwnerEmail: ownerEmail});
  manager.switchUser(accountA);
  manager.saveProfile({sourceResumeId: 'resume-a', skillCatalog: [{id: 'playwright'}]});
  manager.switchUser(accountB);
  assert.equal(manager.snapshot().profile, null);
  manager.saveProfile({sourceResumeId: 'resume-b', skillCatalog: [{id: 'java'}]});
  manager.switchUser(accountA);
  assert.equal(manager.snapshot().profile.sourceResumeId, 'resume-a');
});

test('usa chaves previsíveis sem compartilhar o namespace', () => {
  assert.deepEqual(userStorageKeys(null), {
    records: 'minhasVagas.records.v3.anonymous',
    outbox: 'minhasVagas.outbox.v3.anonymous',
    analysisDraft: 'minhasVagas.analysisDraft.v2.anonymous',
    profile: 'minhasVagas.profile.v1.anonymous'
  });
  assert.notEqual(userStorageKeys(userA).records, userStorageKeys(userB).records);
});

test('uma aba antiga não apaga a exclusão offline da fila de outra conta ou aba', () => {
  const storage = new MemoryStorage();
  const tab = createUserStorage({storage});
  tab.switchUser(accountA);
  tab.rememberDeletion('a');
  const stale = createUserStorage({storage});
  stale.switchUser(accountA);
  stale.saveRecords([{id: 'a'}, {id: 'b'}]);
  stale.saveOutbox([]);
  assert.deepEqual(tab.snapshot().records, [{id: 'b'}]);
  assert.deepEqual(tab.snapshot().outbox, [{id: 'a', op: 'delete'}]);
  assert.deepEqual(tab.switchUser(accountB).outbox, []);
  tab.switchUser(accountA);
  tab.forgetDeletion('a');
  assert.deepEqual(tab.snapshot().outbox, []);
});
