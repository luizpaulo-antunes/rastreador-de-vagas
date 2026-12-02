import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';

const appSource = readFileSync(new URL('../app.js', import.meta.url), 'utf8');
const resumeLibrarySource = readFileSync(new URL('../resume-library.js', import.meta.url), 'utf8');

function blockBetween(source, startNeedle, endNeedle) {
  const start = source.indexOf(startNeedle);
  const end = source.indexOf(endNeedle, start + startNeedle.length);
  assert.ok(start >= 0, `Início do bloco não encontrado: ${startNeedle}`);
  assert.ok(end > start, `Fim do bloco não encontrado: ${endNeedle}`);
  return source.slice(start, end);
}

test('onboarding não abre enquanto a lista de currículos ainda está carregando', () => {
  const block = blockBetween(
    resumeLibrarySource,
    'setOnboardingRequired(required) {',
    'handleAuthChange('
  );

  assert.match(block, /Boolean\(required\)/, 'a intenção de exigir onboarding deve ser normalizada');
  assert.match(block, /\bloaded\b/, 'a biblioteca precisa ter terminado a consulta antes de exigir onboarding');
  assert.match(
    block,
    /(?:resumes\.length\s*===\s*0|!resumes\.length)/,
    'somente uma biblioteca comprovadamente vazia pode exigir onboarding'
  );

  const decisionIndex = Math.max(block.indexOf('resumes.length'), block.indexOf('!resumes.length'));
  const openIndex = block.indexOf('dialog.showModal()');
  assert.ok(decisionIndex >= 0 && openIndex > decisionIndex, 'o modal só pode abrir depois da decisão baseada na lista carregada');
});

test('lista carregada e vazia abre o onboarding obrigatório', () => {
  const block = blockBetween(
    appSource,
    'function handleResumeLibraryState',
    'function openProfileAnalyzer'
  );
  const emptyBranch = block.match(/if \(!resumes\.length\) \{[\s\S]*?\n\s*return;\n\s*\}/)?.[0] || '';

  assert.ok(emptyBranch, 'ramo explícito para uma lista carregada e vazia não foi encontrado');
  assert.match(emptyBranch, /setOnboardingRequired\(true\)/);
});

test('lista não vazia encerra o onboarding mesmo quando o perfil ainda será hidratado', () => {
  const block = blockBetween(
    appSource,
    'function handleResumeLibraryState',
    'function openProfileAnalyzer'
  );
  const emptyBranchEnd = block.indexOf('return;', block.indexOf('if (!resumes.length'));
  const nonEmptyBranch = block.slice(emptyBranchEnd + 'return;'.length);

  const releaseIndex = nonEmptyBranch.indexOf('setOnboardingRequired(false)');
  const hydrationIndex = nonEmptyBranch.indexOf('ensureProfilesForResumes');
  assert.ok(releaseIndex >= 0, 'currículos existentes devem liberar o onboarding imediatamente');
  assert.ok(hydrationIndex < 0 || releaseIndex < hydrationIndex, 'a hidratação do perfil deve acontecer em segundo plano');
  assert.doesNotMatch(
    nonEmptyBranch,
    /setOnboardingRequired\(true\)/,
    'a ausência temporária do perfil processado não pode reabrir o onboarding'
  );
});

test('troca de conta limpa qualquer onboarding obrigatório herdado', () => {
  const block = blockBetween(
    resumeLibrarySource,
    'function syncUserContext()',
    'async function refresh('
  );

  assert.match(block, /onboardingRequired\s*=\s*false/);
  assert.match(block, /onboardingRequired\s*&&\s*dialog\.open/);
  assert.match(block, /if \(inheritedRequiredDialog\) dialog\.close\(\)/);
});

test('biblioteca continua abrindo manualmente pelos ícones, sem depender do onboarding', () => {
  const eventBlock = blockBetween(appSource, 'function setupEvents()', 'async function init()');
  assert.match(eventBlock, /resumeBtn['"]\)\.addEventListener\(['"]click['"],\s*openResumeLibrary\)/);
  assert.match(eventBlock, /resumeNavBtn['"]\)\.addEventListener\(['"]click['"],\s*openResumeLibrary\)/);

  const openBlock = blockBetween(
    resumeLibrarySource,
    'open({onboarding = false} = {}) {',
    'setOnboardingRequired(required) {'
  );
  assert.match(openBlock, /if \(!dialog\.open\) dialog\.showModal\(\)/);
  assert.ok(
    openBlock.indexOf('dialog.showModal()') >= 0,
    'a abertura manual não deve depender de o onboarding estar marcado como obrigatório'
  );
});

test('reconexão consulta currículos mesmo com o modal fechado', () => {
  const block = blockBetween(
    resumeLibrarySource,
    'handleConnectivityChange() {',
    'refresh,'
  );

  assert.match(block, /if \(online\(\) && session\(\) && !loading && !busyAction\) void refresh\(\)/);
  assert.doesNotMatch(block, /dialog\.open/);
});
