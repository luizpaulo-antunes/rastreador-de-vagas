import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';

const appSource = readFileSync(new URL('../app.js', import.meta.url), 'utf8');
const indexHtml = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const styles = readFileSync(new URL('../styles.css', import.meta.url), 'utf8');

test('pipeline visual é agrupado por etapa em uma lista vertical', () => {
  assert.match(appSource, /groupPipelineRecords\(list, \{today: localToday\(\)\}\)/);
  assert.match(appSource, /class="pipeline-group tone-/);
  assert.match(appSource, /group\.id === 'closed'/);
  assert.doesNotMatch(styles, /\.job-list\s*\{[^}]*grid-template-columns/);
});

test('cards expõem hierarquia legível sem depender do antigo gráfico circular', () => {
  assert.match(appSource, /class="fit-badge">\$\{fit\}% aderência/);
  assert.match(appSource, /class="priority-label \$\{priorityClass\(priority\)\}"/);
  assert.match(appSource, /próxima ação: \$\{next\}/);
  assert.doesNotMatch(appSource, /class="fit-ring"/);
});

test('busca anuncia apenas a contagem e estados vazios têm ações distintas', () => {
  assert.match(indexHtml, /id="resultCount"[^>]*role="status"[^>]*aria-live="polite"/);
  assert.match(indexHtml, /<div class="job-list" id="jobList"><\/div>/);
  assert.doesNotMatch(indexHtml, /id="jobList"[^>]*aria-live/);
  assert.match(indexHtml, /id="emptyClearFiltersBtn"/);
  assert.match(appSource, /filteredEmpty \? 'Nenhuma vaga com esses filtros' : 'Seu pipeline começa aqui'/);
});

test('follow-ups, origens e abas do aplicativo são navegáveis', () => {
  assert.match(appSource, /class="followup-item"[^>]*data-edit-id/);
  assert.match(appSource, /class="source-item"[^>]*data-source-value/);
  assert.match(appSource, /addEventListener\('hashchange', \(\) => showViewFromLocation/);
  for (const [href, view] of [['inicio', 'dashboard'], ['buscar', 'search'], ['importar', 'import'], ['candidaturas', 'pipeline'], ['resultados', 'insights']]) {
    assert.ok(indexHtml.includes(`href="#${href}" data-nav-view="${view}"`));
  }
  assert.match(indexHtml, /data-workflow-view="followups"/);
  assert.match(styles, /\.app-nav\s*\{[^}]*position: fixed/);
});
