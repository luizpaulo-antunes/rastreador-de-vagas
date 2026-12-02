import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';

const appSource = readFileSync(new URL('../app.js', import.meta.url), 'utf8');

function functionBlock(name, nextName) {
  const start = appSource.indexOf(`async function ${name}`);
  const end = appSource.indexOf(`async function ${nextName}`, start + 1);
  assert.ok(start >= 0 && end > start, `Bloco ${name} não encontrado.`);
  return appSource.slice(start, end);
}

test('sync do perfil consulta a lista privada atual antes de unir e salvar fontes', () => {
  const block = functionBlock('syncProfileNow', 'storePreparedProfile');
  const listIndex = block.indexOf('await resumeService.list(userId)');
  const loadProfileIndex = block.indexOf('await profileService.load(userId)');
  const mergeIndex = block.indexOf('mergeMasterProfilesForResumes(remote, profile, currentResumes)');
  const saveIndex = block.indexOf('profileService.save({userId, profile: merged})');

  assert.ok(listIndex >= 0, 'a lista de currículos precisa ser relida do servidor');
  assert.ok(loadProfileIndex > listIndex, 'o perfil remoto só deve ser unido após obter a autoridade atual');
  assert.ok(mergeIndex > loadProfileIndex, 'a união deve filtrar fontes pela lista atual');
  assert.ok(saveIndex > mergeIndex, 'o perfil filtrado deve ser salvo somente após a reconciliação');
  assert.match(block, /filter\(item => item\.is_ready !== false\)/);
  assert.match(block, /authoritativeResumeState = \{userId, resumes: currentResumes\}/);
});

test('trocar de conta invalida a autoridade de currículos em memória', () => {
  const start = appSource.indexOf('function switchDataContext');
  const end = appSource.indexOf('function applySession', start + 1);
  assert.ok(start >= 0 && end > start);
  assert.match(appSource.slice(start, end), /authoritativeResumeState = null/);
});
