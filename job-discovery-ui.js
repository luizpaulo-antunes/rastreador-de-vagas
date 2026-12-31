import {usesSeniorQaCriteria} from './eligibility.js?v=1';
import {analyzeJobDescription} from './profile-data.js?v=33';
import {SEARCH_DEFAULTS, SYLISION_EXCLUSION, createPostingMatcher, discoveryEligibility, existingPosting, googleJobSearch, isClosedPosting, isSylisionPosting, parsePostingLinks, postingPlatform, rankPostings, workMode} from './job-discovery.js?v=65';
import {mapLimited, readPosting, searchCatalogs, techCareerSites} from './job-catalogs.js?v=65';
import {normalizeJobLink} from './job-import.js?v=64';
import {localToday, validDate} from './job-dates.js?v=23';
import {isPreparingStatus, isApplication} from './job-metrics.js?v=63';

export function createJobDiscovery({root, mode, getUserId, getProfile, getRecords, persist, enqueueReview, discard, prepare, suggestResume, openResumes, announce, escapeHtml, formatDate}) {
  const control = part => root.querySelector(`[data-job-${part}]`);
  const search = mode === 'search';
  const applied = mode === 'applied';
  control('output').append(document.querySelector('#jobOutputTemplate').content.cloneNode(true));
  const results = control('results');
  const status = control('status');
  const run = control('run');
  const runLabel = run?.textContent.trim();
  const date = control('date');
  const saveButton = control('save');
  control('date-field').hidden = !applied;
  date.required = applied;

  let operation = null;
  let items = [];
  let searchMatches = null;
  let searchSummary = null;
  let notice = '';
  let scope;

  const preferencesKey = () => 'minhasVagas.discoveryPreferences.v1.' + (getUserId() || 'anonymous') + (search ? '' : '.import');
  const prefs = () => ({
    remoteOnly: control('remote')?.checked ?? SEARCH_DEFAULTS.remoteOnly,
    excludeGupy: control('exclude-gupy')?.checked ?? SEARCH_DEFAULTS.excludeGupy,
    maxAge: Number(control('max-age')?.value || SEARCH_DEFAULTS.maxAge),
    keywords: control('keywords')?.value.trim() || '',
    boards: [...(control('boards')?.selectedOptions || [])].map(o => o.value)
  });

  function restorePreferences() {
    if (applied) return;
    let stored;
    try { stored = JSON.parse(localStorage.getItem(preferencesKey())); } catch { /* Use defaults. */ }
    const options = {...SEARCH_DEFAULTS, ...stored};
    control('remote').checked = options.remoteOnly === true;
    control('exclude-gupy').checked = options.excludeGupy === true;
    if (search) {
      control('max-age').value = ['7', '15', '30', '45', '90'].includes(String(options.maxAge)) ? String(options.maxAge) : '45';
      for (const option of control('boards').options) option.selected = Array.isArray(options.boards) && options.boards.includes(option.value);
      control('keywords').value = typeof options.keywords === 'string' ? options.keywords : '';
      control('extra-source').hidden = options.excludeGupy;
    }
  }

  function stop() {
    operation?.abort();
    operation = null;
    if (run) {
      run.disabled = false;
      run.textContent = runLabel;
    }
    control('output').removeAttribute('aria-busy');
  }

  function reset() {
    stop();
    items = [];
    searchMatches = null;
    searchSummary = null;
    notice = '';
    scope = undefined;
    if (control('links')) control('links').value = '';
    if (search) {
      control('sources').hidden = true;
      control('source-list').replaceChildren();
      control('resume').hidden = true;
    }
    control('form')?.reset();
    date.value = '';
    draw();
  }

  function currentItems() {
    const selected = new Set(items.filter(job => job.selected).map(job => job.id));
    return getRecords().filter(record => isPreparingStatus(record.status)
      && !['Descartada', 'A confirmar'].includes(record.status) && !isApplication(record))
      .map(record => ({
        id: record.id, company: record.company, title: record.role, recordStatus: record.status,
        link: record.jobLink, platform: record.postingPlatform || postingPlatform(record.jobLink),
        selected: selected.has(record.id)
      }));
  }

  function activate() {
    if (scope !== getUserId()) {
      scope = getUserId();
      restorePreferences();
    }
    if (applied) {
      date.max = localToday();
      if (!date.value) date.value = date.max;
      items = currentItems();
      draw();
    }
    if (search) {
      control('monitor').checked = readWatch().enabled ?? usesSeniorQaCriteria(getProfile());
      if (!operation) renderSources(readWatch().checked || []);
      updateRecruiterLinks();
      refresh();
    }
  }

  function searchItems() {
    const alreadySaved = createPostingMatcher(getRecords());
    const linkOnly = usesSeniorQaCriteria(getProfile());
    const fresh = searchMatches.filter(job => !alreadySaved(job, {linkOnly}));
    return [...fresh.filter(job => job.eligibility?.state !== 'review').slice(0, 10), ...fresh.filter(job => job.eligibility?.state === 'review').slice(0, 10)];
  }

  function searchNotice() {
    const {succeeded, failed, incomplete} = searchSummary;
    if (!succeeded) return 'As fontes estão indisponíveis. Tente buscar novamente.';
    const eligible = items.filter(job => !reason(job)).length;
    const pending = items.length - eligible + (searchSummary.queued || 0);
    const text = items.length || pending
      ? `${eligible} para aplicar · ${pending} a confirmar. ${succeeded} ${succeeded === 1 ? 'catálogo consultado' : 'catálogos consultados'}.`
      : 'Nenhuma vaga nova corresponde a estes filtros. Você pode ampliar o período ou ajustar os termos.';
    return text + (failed || incomplete ? ' Algumas fontes ou descrições ficaram indisponíveis.' : '');
  }

  function refresh() {
    if (!searchMatches) return;
    const next = searchItems();
    if (items.length === next.length && items.every((job, index) => job === next[index])) return;
    items = next;
    notice = searchNotice();
    draw();
  }

  function matchingRecord(job) {
    return applied ? undefined : existingPosting(job, getRecords(), {linkOnly: usesSeniorQaCriteria(getProfile())});
  }

  function eligibility(job) {
    return !applied && usesSeniorQaCriteria(getProfile()) ? discoveryEligibility(job, createPostingMatcher(getRecords())) : null;
  }

  function reason(job, duplicate = matchingRecord(job), inspectCriteria = true) {
    if (applied) return '';
    if (isSylisionPosting(job)) return SYLISION_EXCLUSION;
    if (job.error && !job.link) return job.error;
    if (duplicate) return `Já no rastreador · Situação atual: ${duplicate.status || 'Não informada'}`;
    if (isClosedPosting(job) || Date.parse(job.expiresAt) <= Date.now()) return 'Candidatura encerrada ou prazo expirado';
    const options = prefs();
    if (options.excludeGupy && (job.platform === 'Gupy' || job.applicationDestinationUnknown)) return 'Excluída pelo filtro de plataforma';
    const decision = inspectCriteria && eligibility(job);
    if (decision && decision.state !== 'eligible') return (decision.state === 'review' ? 'A confirmar' : 'Excluída') + ' · ' + decision.criteria.filter(c => c.state !== 'ok').map(c => c.label).join(', ');
    if (options.remoteOnly && workMode(job) === 'onsite') return 'Excluída pelo filtro de trabalho remoto';
    return '';
  }

  function metadata(job) {
    if (applied) return [job.recordStatus, job.platform].filter(Boolean).join(' · ');
    const workplace = {remote: 'Remoto', onsite: 'Presencial ou híbrida', unknown: 'Modalidade a confirmar'}[workMode(job)];
    const posted = job.postedAt?.slice(0, 10);
    return [job.platform, workplace, job.location, validDate(posted) ? 'Publicada em ' + formatDate(posted) : '',
      job.verification === 'published' ? 'Publicada na fonte consultada' : 'Candidatura a confirmar']
      .filter(Boolean).join(' · ');
  }

  function safeLink(url) {
    try { return escapeHtml(normalizeJobLink(url)); } catch { return ''; }
  }

  function draw() {
    const opened = new Set([...results.querySelectorAll('details[open]')].map(element => element.closest('[data-discovery-index]').dataset.discoveryIndex));
    results.innerHTML = items.map((job, index) => {
      const duplicate = matchingRecord(job);
      const blocked = reason(job, duplicate);
      const link = safeLink(job.link);
      const analysis = job.analysis;
      const fit = analysis && (analysis.overallScore === null ? 'Aderência parcial' : 'Aderência ' + analysis.overallScore + '%');
      const coverage = analysis?.totalRequirementCount ? ` · ${analysis.evaluatedRequirementCount} de ${analysis.totalRequirementCount} itens comparados` : '';
      const matches = analysis?.matches.slice(0, 4).map(item => item.label).join(', ');
      const resume = !applied && !blocked && suggestResume(job.description || '');
      const decision = eligibility(job);
      const needsReview = !search && !applied && link && (!blocked || (!duplicate && decision?.state === 'review'));
      const title = duplicate?.role || job.title || (blocked ? (job.platform ? 'Anúncio na ' + job.platform : 'Link indisponível') : 'Vaga a completar');
      const company = duplicate?.company || job.company;
      return `<article class="discovery-card opportunity-card" data-discovery-index="${index}">
        <label class="discovery-check discovery-card-title">
          <input type="checkbox" data-discovery-select ${job.selected && !blocked ? 'checked' : ''} ${blocked ? 'disabled' : ''}>
          <span><strong>${escapeHtml(title)}</strong>${company ? `<span>${escapeHtml(company)}</span>` : ''}</span>
        </label>
        <p class="report-note">${escapeHtml(blocked || metadata(job))}</p>
        ${decision ? `<details><summary>Critérios e evidências</summary>${decision.criteria.map(c => `<p><strong>${escapeHtml(c.label)}</strong> · ${escapeHtml(c.evidence)}</p>`).join('')}</details>` : ''}
        ${job.error && needsReview ? `<p class="discovery-row-error">${escapeHtml(job.error)} Preencha os dados abaixo.</p>` : ''}
        ${fit && !blocked ? `<p class="discovery-fit"><strong>${escapeHtml(fit)}</strong>${escapeHtml(coverage)}</p>` : ''}
        ${matches && !blocked ? `<p class="report-note">Em comum com seu currículo · ${escapeHtml(matches)}</p>` : ''}
        ${resume ? `<p class="report-note">Currículo sugerido · ${escapeHtml([resume.label, resume.reason].filter(Boolean).join(' · '))}</p>` : ''}
        ${needsReview ? `<details ${!job.title || !job.company || opened.has(String(index)) ? 'open' : ''}>
          <summary>Revisar dados</summary>
          <div class="form-grid">
            <label>Cargo<input data-discovery-field="title" maxlength="180" value="${escapeHtml(job.title)}"></label>
            <label>Empresa<input data-discovery-field="company" maxlength="120" value="${escapeHtml(job.company)}"></label>
            <label class="span-2">Descrição<textarea data-discovery-field="description" rows="4" maxlength="30000">${escapeHtml(job.description)}</textarea></label>
          </div>
        </details>` : ''}
        ${applied || link || (!blocked && getProfile()) ? `<div class="discovery-card-actions">
          ${link ? `<a class="text-button" href="${link}" target="_blank" rel="noopener noreferrer">Abrir anúncio</a>` : ''}
          ${!applied && !blocked && getProfile() ? '<button type="button" class="text-button" data-discovery-prepare>Ver aderência e carta</button>' : ''}
          ${applied ? `<button type="button" class="text-button danger-text" data-discovery-discard aria-label="Descartar vaga: ${escapeHtml(title)} — ${escapeHtml(job.company || '')}">Descartar vaga</button>` : ''}
        </div>` : ''}
      </article>`;
    }).join('');
    if (applied && !items.length) {
      results.innerHTML = '<div class="empty-inline opportunity-empty"><p>Nenhuma vaga aguardando candidatura.</p><a class="text-button" href="#importar">Importar vagas</a></div>';
    }
    control('review-link').hidden = applied || !getRecords().some(record => record.status === 'A confirmar');
    updateActions();
    status.textContent = notice;
  }

  function updateActions() {
    const available = items.filter(job => !reason(job));
    const selected = available.filter(job => job.selected).length;
    control('actions').hidden = !available.length;
    control('select-all').textContent = selected && selected === available.length ? 'Limpar seleção' : 'Selecionar disponíveis';
    saveButton.disabled = !selected || Boolean(operation);
    saveButton.textContent = (applied ? 'Confirmar envios' : 'Salvar vagas') + (selected ? ` (${selected})` : '');
  }

  const monitorKey = () => 'minhasVagas.companyWatch.v1.' + getUserId();
  function readWatch() {
    try { return JSON.parse(localStorage.getItem(monitorKey())) || {}; } catch { return {}; }
  }
  function writeWatch(state) {
    if (!getUserId()) return;
    try { localStorage.setItem(monitorKey(), JSON.stringify(state)); } catch { /* Monitoring continues for this visit. */ }
  }
  function reportWatch(found, ranked) {
    const prior = readWatch();
    const eligible = ranked.filter(job => job.eligibility?.state !== 'review' && !matchingRecord(job));
    const counts = new Map();
    for (const job of eligible) counts.set(job.catalogKey, (counts.get(job.catalogKey) || 0) + 1);
    const checked = found.sources.map(s => ({...s, eligible: counts.get(s.key) || 0}));
    const now = Date.now();
    const seen = Object.fromEntries(Object.entries(prior.seen || {}).filter(([,at]) => now-at < 90*86400000));
    const fresh = eligible.filter(job => !seen[job.link]);
    for (const job of eligible) seen[job.link] = now;
    writeWatch({...prior, at: now, checked, seen});
    if (control('monitor').checked && fresh.length) announce(fresh.length + ' nova(s) vaga(s) compatível(is) em Buscar vagas.');
    renderSources(checked);
  }

  function renderSources(sources) {
    control('sources').hidden = !sources.length;
    control('source-list').innerHTML = sources.map(s => {
      const state = !s.available ? 'Consulta falhou' : s.incomplete ? `Consulta parcial · ${s.eligible || 0} elegíveis`
        : s.eligible ? `${s.eligible} elegíveis` : 'Nenhuma vaga compatível';
      return `<p><strong>${escapeHtml(s.board)}</strong> · ${escapeHtml(s.platform)} · ${escapeHtml(state)} · ${escapeHtml(new Date(s.checkedAt).toLocaleString('pt-BR'))}</p>`;
    }).join('');
  }

  async function load(event) {
    event?.preventDefault();
    if (operation) return;
    const profile = getProfile();
    if (search && !profile) {
      notice = 'Envie um currículo em PDF para usar a busca. Se já enviou, aguarde o processamento.';
      control('resume').hidden = false;
      draw();
      return;
    }
    if (search) control('resume').hidden = true;
    if (!navigator.onLine) {
      status.textContent = 'Conecte-se à internet para consultar os anúncios.';
      return;
    }
    const options = prefs();
    const input = search ? [] : parsePostingLinks(control('links').value);
    if (!search && (!input.length || input.length > 40)) {
      status.textContent = 'Informe de 1 a 40 links por lote.';
      control('links').focus();
      return;
    }
    const controller = new AbortController();
    const owner = getUserId();
    const current = () => operation === controller && owner === getUserId();
    operation = controller;
    items = [];
    searchMatches = null;
    searchSummary = null;
    if (search) renderSources([]);
    notice = search ? 'Consultando páginas de carreira…' : `Lendo ${input.length} ${input.length === 1 ? 'anúncio' : 'anúncios'}…`;
    run.disabled = true;
    run.textContent = search ? 'Buscando vagas…' : 'Lendo anúncios…';
    control('output').setAttribute('aria-busy', 'true');
    draw();
    try {
      if (search) {
        const found = await searchCatalogs(profile, options, {signal: controller.signal});
        if (!current()) return;
        const ranked = rankPostings(found.jobs, {profile, preferences: options, records: getRecords(), includeReview: true, limit: Infinity});
        const added = await enqueueReview(ranked.filter(job => !reason(job, matchingRecord(job), false)), current);
        if (!current()) return;
        searchMatches = ranked;
        searchSummary = {...found, queued: added};
        items = searchItems();
        reportWatch(found, searchMatches);
        notice = searchNotice();
      } else {
        let read = 0;
        const loaded = await mapLimited(input, 4, async job => {
          controller.signal.throwIfAborted();
          try {
            if (reason(job, matchingRecord(job), false)) return job;
            const posting = await readPosting(job.link, {signal: controller.signal});
            return {...job, ...posting, checkedAt: new Date().toISOString(),
              analysis: profile ? analyzeJobDescription(posting.description, {profile, title: posting.title}) : null};
          } catch (error) {
            return {...job, error: error.message};
          } finally {
            if (current()) status.textContent = `Analisando links · ${++read} de ${input.length}`;
          }
        });
        if (!current()) return;
        items = loaded.flatMap(result => result.value ? [result.value] : []);
        const added = await enqueueReview(items.filter(job => !reason(job, matchingRecord(job), false)), current);
        if (!current()) return;
        const available = items.filter(job => !reason(job)).length;
        const needReview = items.filter(job => job.error && !reason(job)).length;
        notice = `${items.length} ${items.length === 1 ? 'link revisado' : 'links revisados'} · ${available} ${available === 1 ? 'disponível' : 'disponíveis'} para salvar.`;
        if (added) notice += ' Adicionadas a A confirmar: ' + added + '.';
        if (needReview) notice += ` ${needReview} ${needReview === 1 ? 'anúncio precisa' : 'anúncios precisam'} de preenchimento manual.`;
      }
    } catch {
      if (current()) notice = 'Não foi possível concluir a consulta. Tente novamente.';
    } finally {
      if (current()) {
        stop();
        draw();
        if (!root.hidden) {
          status.focus({preventScroll: true});
          if (status.getBoundingClientRect().top > window.innerHeight * .72) {
            status.scrollIntoView({block: 'start'});
          }
        }
      }
    }
  }

  function save() {
    const selected = items.filter(job => job.selected && !reason(job));
    if (applied && (!validDate(date.value) || !date.reportValidity())) {
      status.textContent = 'Informe uma data válida para o envio.';
      date.focus();
      return;
    }
    const incomplete = selected.find(job => !job.title?.trim() || !job.company?.trim());
    if (incomplete) {
      status.textContent = 'Preencha o cargo e a empresa nas vagas selecionadas.';
      const card = results.querySelector(`[data-discovery-index="${items.indexOf(incomplete)}"]`);
      card.querySelector('details').open = true;
      card.querySelector(incomplete.title?.trim() ? '[data-discovery-field="company"]' : '[data-discovery-field="title"]').focus();
      return;
    }
    const payload = selected.map(job => ({
      ...job,
      title: job.title?.trim() || '',
      company: job.company?.trim() || '',
      description: job.description?.trim() || job.description || ''
    }));
    const saved = persist(payload, applied ? date.value : '');
    if (applied) items = currentItems();
    if (searchMatches) items = searchItems();
    notice = applied
      ? `${saved} ${saved === 1 ? 'candidatura registrada' : 'candidaturas registradas'}.`
      : `${saved} ${saved === 1 ? 'vaga salva' : 'vagas salvas'} em Vagas → Para preparar.`;
    draw();
  }

  function updateRecruiterLinks() {
    const option = control('recruiter').selectedOptions[0];
    const site = new URL(option.dataset.site || option.value);
    control('recruiter-site').href = site.href;
    control('recruiter-site-label').textContent = option.dataset.siteLabel || 'Abrir site';
    control('recruiter-domain').textContent = site.hostname.replace(/^www\./, '');
    const note = control('recruiter-note');
    const message = option.dataset.note || '';
    if (note.textContent !== message) note.textContent = message;
    note.hidden = !message;
    const link = control('recruiter-search');
    link.hidden = site.hostname === 'lnkd.in';
    if (link.hidden) link.removeAttribute('href');
    else link.href = googleJobSearch(getProfile(), prefs(), undefined, site.host + site.pathname.replace(/\/$/, ''));
  }

  if (search) {
    control('monitor').addEventListener('change', () => writeWatch({...readWatch(), enabled:control('monitor').checked}));
    async function monitor() {
      if (!getUserId() || !getProfile() || !navigator.onLine || operation) return;
      const check = async () => {
        const state = readWatch();
        if (!(state.enabled ?? usesSeniorQaCriteria(getProfile())) || Date.now() - (state.at || 0) < 1800000) return;
        activate();
        writeWatch({...state, at:Date.now()});
        await load();
      };
      if (navigator.locks) await navigator.locks.request(monitorKey(), {ifAvailable:true}, lock => lock && check());
      else await check();
    }
    window.setInterval(monitor, 60000);
    const sites = control('tech-sites');
    const qaSites = control('qa-sites');
    for (const {name, url, qa, board} of techCareerSites) {
      (qa ? qaSites : sites).append(new Option(name, url));
      control('boards').append(new Option(name, board));
    }
    control('recruiter').selectedIndex = 0;
    updateRecruiterLinks();
    control('recruiter').addEventListener('input', updateRecruiterLinks);
    control('recruiter').addEventListener('change', updateRecruiterLinks);
    control('form').addEventListener('input', updateRecruiterLinks);
    control('recruiter-site').addEventListener('click', updateRecruiterLinks);
    control('recruiter-search').addEventListener('click', updateRecruiterLinks);
  }
  control('form')?.addEventListener('submit', load);
  control('google')?.addEventListener('click', event => {
    event.currentTarget.href = googleJobSearch(getProfile(), prefs());
  });
  control('resume')?.addEventListener('click', openResumes);
  control('form')?.addEventListener('change', event => {
    if (!event.target.matches('input, select') || event.target === control('monitor')) return;
    try { localStorage.setItem(preferencesKey(), JSON.stringify(prefs())); } catch { /* Keep controls usable. */ }
    if (search) control('extra-source').hidden = prefs().excludeGupy;
    if (operation) {
      stop();
      notice = 'Filtros atualizados. Inicie uma nova consulta.';
    }
    if (search) {
      renderSources([]);
      items = [];
      searchMatches = null;
      searchSummary = null;
    }
    notice = search ? '' : notice;
    draw();
  });
  results.addEventListener('input', event => {
    const card = event.target.closest('[data-discovery-index]');
    const job = items[card?.dataset.discoveryIndex];
    if (!job) return;
    if (event.target.hasAttribute('data-discovery-select')) job.selected = event.target.checked;
    const field = event.target.dataset.discoveryField;
    if (field) {
      job[field] = event.target.value.trim();
      job.analysis = null;
      if (isSylisionPosting(job)) status.textContent = SYLISION_EXCLUSION;
      else if (status.textContent === SYLISION_EXCLUSION) status.textContent = notice;
    }
    updateActions();
  });
  results.addEventListener('change', event => { if (event.target.dataset.discoveryField) draw(); });
  results.addEventListener('click', async event => {
    const button = event.target.closest('[data-discovery-prepare], [data-discovery-discard], [data-discovery-review]');
    if (!button) return;
    const job = items[button.closest('[data-discovery-index]').dataset.discoveryIndex];
    if (button.hasAttribute('data-discovery-review')) {
      if (reason(job, matchingRecord(job), false)) return;
      const owner = getUserId();
      await enqueueReview([job], () => getUserId() === owner);
      if (getUserId() === owner) draw();
      return;
    }
    if (applied && button.hasAttribute('data-discovery-discard')) {
      if (!discard(job.id)) return;
      notice = 'Vaga descartada. Você pode reabri-la em Vagas por etapa.';
      status.textContent = notice;
      status.focus({preventScroll: true});
      return;
    }
    if (!job.description?.trim()) {
      status.textContent = 'Adicione a descrição para analisar a aderência e montar a carta.';
      return;
    }
    prepare(job);
  });
  control('select-all').addEventListener('click', () => {
    const available = items.filter(job => !reason(job));
    const allSelected = available.every(job => job.selected);
    for (const job of available) job.selected = !allSelected;
    for (const input of results.querySelectorAll('[data-discovery-select]')) {
      input.checked = !input.disabled && items[input.closest('[data-discovery-index]').dataset.discoveryIndex].selected === true;
    }
    updateActions();
  });
  saveButton.addEventListener('click', save);

  return {activate, refresh, reset};
}
