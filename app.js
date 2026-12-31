import {answerLabels, reviewCriteria, reviewedEligibility, registerReview, reviewJobId, startReview} from './job-review.js?v=63';
import {rankResumes, resumeDraft} from './resume-match.js?v=1';
import {linkedInSkillSource, confirmedSkillSource} from './linkedin-skills.js?v=1';
import {usesSeniorQaCriteria, evaluateSeniorQa} from './eligibility.js?v=1';
import {summarizeCompanies} from './job-companies.js?v=63';
import {normalizeJobRecord, parseJobBackup, restoreJobBackup, uid} from './job-records.js?v=63';
import {deleteCloudJob, readCloudJobs, reconcileCloudJobs, saveCloudJob} from './job-sync.js?v=64';
import {addDays, dayDiff, localToday, validDate} from './job-dates.js?v=23';
import {analyzeJobDescription, visibleSkillsByGroup} from './profile-data.js?v=33';
import {importJobFromScreenshots, isLinkedInJobLink, normalizeJobLink} from './job-import.js?v=64';
import {canCheckPosting, checkPostingDetail, applyPostingCheck, isClosedUnappliedPosting, postingLabels, postingReasons, reconcilePostingClosure} from './posting-check.js?v=64';
import {mapLimited, readPosting, searchCatalogs} from './job-catalogs.js?v=65';
import {createJobDiscovery} from './job-discovery-ui.js?v=65';
import {SEARCH_DEFAULTS, createPostingMatcher, discoveryEligibility, rankPostings, SYLISION_EXCLUSION, existingPosting, isSylisionPosting, postingKey, postingPlatform, workMode} from './job-discovery.js?v=65';
import {recordFromDiscoveredPosting} from './job-posting-record.js?v=65';
import {buildCoverLetter} from './cover-letter.js?v=18';
import {
  authErrorInfo,
  isExpiredAuthSession,
  parseAuthCallbackError,
  removeAuthCallbackError,
  validateAuthCredentials,
  validateEmailAddress,
  validatePassword
} from './auth-utils.js?v=18';
import {applicationFormDefaults, applicationFormRecord, applicationRecords, fitPercentage, hasPriorSubmission, isApplication, isPreparingStatus, savedJobFormDefaults, trackedRecords} from './job-metrics.js?v=63';
import {buildJobEmail, emailFromJobDescription, jobEmailLinks} from './job-email.js?v=33';
import {followupTiming, groupPipelineRecords, hasPendingFollowup, isOverdueAwaitingFollowup} from './job-pipeline.js?v=63';
import {
  EVENT_TYPES, INTERVIEW_STAGES, PROCESS_STAGES, REJECTION_REASONS, REJECTION_STAGES, REPORT_COUNTS,
  hasRecruiterInvitation, isProcessClosed, mergeProcessHistory, processEvents, processStageLabel, recordProcessEvent, resultFacts, resumeVersionLabel, summarizeSearch, UNSPECIFIED_RESUME
} from './job-results.js?v=63';
import {createUserStorage} from './user-storage.js?v=25';
import {createResumeService} from './resume-service.js?v=18';
import {createResumeLibrary} from './resume-library.js?v=18';
import {createProfileService} from './profile-service.js?v=18';
import {resumeLanguageLabel} from './resume-utils.js?v=18';
import {extractPdfText} from './resume-pdf.js?v=18';
import {
  buildUserProfileFromResumeText,
  masterProfileHasResume,
  mergeMasterProfiles,
  mergeMasterProfilesForResumes,
  reconcileMasterProfileResumes,
  upsertResumeProfile, upsertMasterProfileSource
} from './user-profile.js?v=61';
import {findLegacyContamination, purgeLegacyLocalState} from './account-isolation.js?v=18';

const OPTIONS = {
  status: ['Vaga salva', 'Avaliando', 'A confirmar', 'Para aplicar', 'Aplicada', 'Confirmação recebida', ...PROCESS_STAGES, 'Contratada', 'Rejeitada', 'Sem resposta', 'Retirada', 'Vaga cancelada ou suspensa', 'Oferta recusada', 'Vaga encerrada', 'Descartada'],
  source: ['LinkedIn', 'Site da empresa', 'Indicação', 'Recruiter/Headhunter', 'Indeed', 'Glassdoor', 'Gupy', 'Vagas.com', 'Comunidade/Grupo', 'Outro'],
  response: ['Não se aplica', 'Aguardando', 'Resposta positiva', 'Resposta negativa', 'Sem resposta'],
  priority: ['Alta', 'Média', 'Baixa'],
  resumeUsed: [UNSPECIFIED_RESUME],
  contract: ['Não informado', 'CLT', 'PJ', 'Contractor', 'Freelance', 'Temporário'],
  currency: ['Não informado', 'USD', 'BRL', 'EUR', 'GBP', 'CAD']
};

// O código publicado começa vazio para não expor candidaturas ou contatos.
// Os dados existentes entram pelo backup JSON ou pela migração automática local.
const INITIAL_RECORDS = [];

const $ = selector => document.querySelector(selector);
const $$ = selector => [...document.querySelectorAll(selector)];
const jobDialog = $('#jobDialog');
const accountDialog = $('#accountDialog');
const profileDialog = $('#profileDialog');
const jobForm = $('#jobForm');
const emailDialog = $('#emailDialog');
const emailForm = $('#emailForm');
const cloudConfig = window.JOB_TRACKER_CONFIG || {};
const cloudEnabled = Boolean(cloudConfig.supabaseUrl && cloudConfig.supabaseAnonKey && !cloudConfig.supabaseUrl.includes('COLE_'));
const legacyProfileOwnerEmail = String(cloudConfig.legacyProfileOwnerEmail || '').trim().toLowerCase();

const userStorage = createUserStorage({
  storage: localStorage,
  initialRecords: INITIAL_RECORDS,
  legacyOwnerEmail: legacyProfileOwnerEmail,
  normalizeRecord: normalizeJobRecord
});
// Do not render any persisted namespace before Supabase resolves the account.
// This prevents a stale anonymous/legacy cache from flashing on screen.
let records = [];
let outbox = [];
let analysisDraft = {};
let postingContext = {};
let userProfile = null;
let supabase = null;
let session = null;
let authMode = 'signin';
let accountView = 'auth';
let cloudState = cloudEnabled ? 'loading' : 'disabled';
let cloudErrorMessage = '';
let authSubmitting = false;
let passwordResetSubmitting = false;
let passwordUpdateSubmitting = false;
let signOutSubmitting = false;
let syncInFlight = false;
let outboxFlush = null;
let dataScopeVersion = 0;
let lastAnalysis = null;
let analysisImport = null;
let draftBeforeImport = null;
let resumeLibrary = null;
let resumeService = null;
let profileService = null;
let profileHydrations = new Map();
let profileWriteQueue = Promise.resolve();
let profileRevision = 0;
let profileCloudStatus = 'idle';
let pendingResumeLibraryState = null;
let profileSyncPending = false;
let authoritativeResumeState = null;
let editingEventId = '';
let emailJobId = '';
const jobDiscovery = {};
const recommendationPeriods = [15, 30, 45, 90];
const recommendationOptions = {...SEARCH_DEFAULTS, maxAge: recommendationPeriods.at(-1)};

function recommendationPeriod(job, now) {
  const age = now - Date.parse(job.postedAt);
  return recommendationPeriods.find(days => age <= days * 86400000) ?? Infinity;
}
let postingRun = null;
let recommendationRequest = null;
let recommendedJobs = null;
let recommendationNotice = '';
let activeView = 'dashboard';
let pendingPipelineFilter = '';

const VIEW_HASHES = {
  dashboard: '#inicio', search: '#buscar', import: '#importar', pipeline: '#candidaturas',
  review: '#a-confirmar', applied: '#registrar-envios', followups: '#follow-ups', insights: '#resultados', companies: '#empresas'
};

function saveLocalRecords() {
  if (!userStorage.saveRecords(records)) showToast('Não foi possível salvar neste aparelho.');
}

function saveOutbox() {
  userStorage.saveOutbox(outbox);
}

function formatDate(value, compact = false) {
  if (!validDate(value)) return '—';
  return new Intl.DateTimeFormat('pt-BR', compact ? {day: '2-digit', month: 'short'} : {}).format(new Date(`${value}T12:00:00`));
}

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>'"]/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;',"'":'&#39;','"':'&quot;'}[char]));
}

function isTerminal(record) {
  return isProcessClosed(record.status);
}

function statusTone(status) {
  if (['Oferta recebida', 'Contratada'].includes(status)) return 'success';
  if (status?.startsWith('Entrevista') || ['Desafio técnico', 'Triagem'].includes(status)) return 'purple';
  if (isProcessClosed(status) || status === 'Sem resposta') return 'danger';
  if (['Aplicada', 'Confirmação recebida'].includes(status)) return 'accent';
  return 'warning';
}

function priorityClass(priority) {
  return priority === 'Alta' ? 'high' : priority === 'Média' ? 'medium' : '';
}

function populateSelect(id, values, blankLabel) {
  const select = $(`#${id}`);
  const current = select.value;
  select.innerHTML = `${blankLabel ? `<option value="">${blankLabel}</option>` : ''}${values.map(value => `<option value="${escapeHtml(value)}">${escapeHtml(value)}</option>`).join('')}`;
  if ([...select.options].some(option => option.value === current)) select.value = current;
}

function setupSelects() {
  populateSelect('statusFilter', OPTIONS.status, 'Todos');
  populateSelect('sourceFilter', OPTIONS.source, 'Todas');
  populateSelect('responseFilter', OPTIONS.response, 'Todas');
  const returnTypes = document.createElement('optgroup');
  returnTypes.label = 'Histórico e prazo';
  for (const [key, label] of REPORT_COUNTS) {
    returnTypes.append(new Option(label, `return:${key}`));
  }
  $('#responseFilter').append(returnTypes);
  populateSelect('priorityFilter', OPTIONS.priority, 'Todas');
  for (const key of ['status', 'source', 'priority', 'resumeUsed', 'contract', 'currency']) populateSelect(key, OPTIONS[key]);
  $('#eventType').innerHTML = '<option value="">Escolha o tipo</option>' + Object.entries(EVENT_TYPES)
    .map(([type, {label}]) => `<option value="${type}">${label}</option>`).join('');
  populateSelect('companyStatus', OPTIONS.status, 'Todas as situações');
  populateSelect('companyResponse', OPTIONS.response, 'Todas as respostas');
  populateSelect('companySource', OPTIONS.source, 'Todas as origens');
  populateSelect('companyPriority', OPTIONS.priority, 'Todas as prioridades');
  populateSelect('companyRejectionStage', REJECTION_STAGES, 'Todas as etapas');
  populateSelect('companyRejectionReason', REJECTION_REASONS, 'Todos os motivos');
  $('#companyFilter').replaceChildren(new Option('Todo o histórico', ''), new Option('Sem retorno registrado', 'none'),
    new Option('Com retorno registrado', 'received'), ...REPORT_COUNTS.map(([key, label]) => new Option(label, key)),
    new Option(EVENT_TYPES.reopened.label, 'reopened'));
  populateSelect('eventReason', REJECTION_REASONS, 'Não informado');
}

function updateResumeOptions(resumes = []) {
  const historical = records.map(record => resumeVersionLabel(record.resumeUsed));
  const personal = resumes.filter(resume => resume?.title).map(describeResumeVersion);
  OPTIONS.resumeUsed = [...new Set([UNSPECIFIED_RESUME, ...personal, ...historical])];
  populateSelect('resumeUsed', OPTIONS.resumeUsed);
}

function describeResumeVersion(resume) {
  const language = resumeLanguageLabel(resume.language_code);
  const target = String(resume.target_role || '').trim();
  return `${resume.title} — ${language}${target ? ` · ${target}` : ''} · v${resume.version || 1}`;
}

function postingLanguage(description) {
  const text = String(description || '').toLocaleLowerCase('pt-BR');
  const pt = text.match(/\b(?:vaga|para|com|experiência|requisitos|você|conhecimento|responsabilidades)\b/g)?.length || 0;
  const en = text.match(/\b(?:with|you|your|and|experience|requirements|responsibilities|about)\b/g)?.length || 0;
  return en > pt ? 'en' : 'pt-BR';
}

function suggestResume(description) {
  if (!session) return null;
  const resumes = (authoritativeResumesFor(session.user.id) || []).filter(resume => resume.title && resume.is_ready !== false);
  const language = postingLanguage(description);
  const choice = rankResumes(resumes, activeProfile(), description, language)[0];
  if (!choice) return null;
  const hits = choice.matches.filter(skill => skill.id !== 'seniority').slice(0, 4).map(skill => skill.label);
  return {...choice, label: describeResumeVersion(choice.resume), reason: hits.length ?
    'Evidências no PDF: ' + hits.join(', ') : 'Seleção pelo idioma e versão disponível'};

}

function ensureSelectValue(select, value) {
  if (!select || !value || [...select.options].some(option => option.value === value)) return;
  const option = document.createElement('option');
  option.value = value;
  option.textContent = value;
  select.append(option);
}

function filteredRecords() {
  const today = localToday();
  const query = $('#searchFilter').value.trim().toLocaleLowerCase('pt-BR');
  const filters = {
    status: $('#statusFilter').value,
    source: $('#sourceFilter').value,
    response: $('#responseFilter').value,
    priority: $('#priorityFilter').value
  };
  const rank = {Alta: 0, Média: 1, Baixa: 2};
  return records.filter(record => {
    const haystack = [record.company, record.role, record.contact, record.contactEmail, record.sourceDetail, record.notes].join(' ').toLocaleLowerCase('pt-BR');
    return (!query || haystack.includes(query)) && Object.entries(filters).every(([key, value]) => {
      if (!value || record[key] === value) return true;
      if (key !== 'response' || !value.startsWith('return:') || !isApplication(record)) return false;
      return Boolean(resultFacts(record, today)[value.slice('return:'.length)]);
    });
  }).sort((a, b) => {
    const overdueFirst = Number(isOverdueAwaitingFollowup(b, today)) - Number(isOverdueAwaitingFollowup(a, today));
    return overdueFirst || (rank[a.priority] ?? 9) - (rank[b.priority] ?? 9) || validDate(b.dateFound).localeCompare(validDate(a.dateFound));
  });
}

function hasActiveJobFilters() {
  return Boolean(
    $('#searchFilter').value.trim()
    || ['statusFilter', 'sourceFilter', 'responseFilter', 'priorityFilter'].some(id => $(`#${id}`).value)
  );
}

function setMetric(name, value) {
  for (const element of document.querySelectorAll(`[data-metric="${name}"]`)) element.textContent = value;
}

function renderMetrics(followups) {
  const tracked = trackedRecords(records);
  const applied = applicationRecords(records);
  const today = localToday();
  const replies = applied.filter(record => resultFacts(record, today).replied);
  const interviews = records.filter(record => PROCESS_STAGES.includes(record.status));
  const overdue = followups.filter(record => record.followupDate < today).length;
  const dueToday = followups.filter(record => record.followupDate === today).length;
  const prepare = records.filter(record => record.status === 'Para aplicar').length;
  const savedOnly = records.filter(record => record.status === 'Vaga salva' || record.status === 'Avaliando').length;
  setMetric('applications', applied.length);
  setMetric('response', applied.length ? `${percent(replies.length, applied.length)}%` : '—');
  setMetric('interview', interviews.length);
  setMetric('followups', followups.length);
  const followupDetail = [
    overdue ? `${overdue} ${overdue === 1 ? 'atrasado' : 'atrasados'}` : '',
    dueToday ? `${dueToday} para hoje` : ''
  ].filter(Boolean).join(' · ');
  setMetric('followup-detail', followupDetail || (followups.length ? 'agendados' : 'nada agendado'));
  const briefBits = [
    `Você acompanha ${tracked.length} ${tracked.length === 1 ? 'vaga' : 'vagas'} no total`
  ];
  if (prepare) briefBits.push(`${prepare} ${prepare === 1 ? 'pronta para aplicar' : 'prontas para aplicar'}`);
  if (savedOnly) briefBits.push(`${savedOnly} ainda em avaliação`);
  const brief = `${briefBits.join(' · ')}.`;
  $('#dashboardBrief').textContent = brief;
  const searchBrief = prepare
    ? `${prepare} ${prepare === 1 ? 'vaga pronta' : 'vagas prontas'} no pipeline · busca até 10 anúncios novos fora do rastreador.`
    : 'Busca anúncios alinhados ao currículo e fora do que você já cadastrou.';
  const importBrief = prepare
    ? `${prepare} aguardando envio · importe mais links para ampliar o funil.`
    : 'Cole links públicos para cadastrar em lote em Para preparar.';
  const searchBriefEl = $('#searchBrief');
  const importBriefEl = $('#importBrief');
  if (searchBriefEl) searchBriefEl.textContent = searchBrief;
  if (importBriefEl) importBriefEl.textContent = importBrief;
  $('#dashboardDate').dateTime = today;
  $('#dashboardDate').textContent = new Intl.DateTimeFormat('pt-BR', {day: 'numeric', month: 'long'}).format(new Date(`${today}T12:00:00`));
}

function updatePipelineBrief(list) {
  const brief = $('#pipelineBrief');
  if (!brief) return;
  if (activeView === 'applied') {
    const prepare = records.filter(record => record.status === 'Para aplicar').length;
    brief.textContent = prepare
      ? `${prepare} ${prepare === 1 ? 'vaga' : 'vagas'} em Para preparar aguardam a data de envio.`
      : 'Importe ou cadastre vagas em Para preparar antes de registrar envios.';
    return;
  }
  if (activeView === 'review') {
    const count = records.filter(record => record.status === 'A confirmar').length;
    brief.textContent = count === 1 ? '1 vaga aguardando confirmação.' : count + ' vagas aguardando confirmação.';
    return;
  }
  if (activeView === 'followups') {
    const pending = records.filter(hasPendingFollowup).length;
    brief.textContent = pending
      ? `${pending} ${pending === 1 ? 'follow-up pendente' : 'follow-ups pendentes'}.`
      : 'Nenhum follow-up agendado no momento.';
    return;
  }
  if (activeView !== 'pipeline') return;
  const prepare = records.filter(record => record.status === 'Para aplicar').length;
  const tracked = trackedRecords(records).length;
  const parts = hasActiveJobFilters()
    ? [`${list.length} ${list.length === 1 ? 'vaga' : 'vagas'} no recorte`]
    : [`${tracked} ${tracked === 1 ? 'vaga rastreada' : 'vagas rastreadas'}`];
  if (prepare && !$('#statusFilter').value) parts.push(`${prepare} para enviar`);
  brief.textContent = `${parts.join(' · ')}.`;
}

function renderJobs() {
  const list = filteredRecords();
  const groups = groupPipelineRecords(list, {today: localToday()});
  const activeFilters = hasActiveJobFilters();
  const totalLabel = `${list.length} ${list.length === 1 ? 'vaga' : 'vagas'}`;
  renderReviewQueue();
  $('#resultCount').textContent = totalLabel;
  updatePipelineBrief(list);
  $('#emptyState').hidden = list.length > 0;
  $('#jobList').innerHTML = groups.map(group => {
    const headingId = `pipeline-group-${group.id}`;
    const cards = group.records.map(record => {
      const fit = fitPercentage(record.fit);
      const terminal = isTerminal(record);
      const timing = followupTiming(terminal ? null : record, localToday());
      const waitingLabel = isApplication(record) && resultFacts(record, localToday()).overdue ? noReplyLabel(record) : '';
      const next = terminal ? 'Processo encerrado' : record.nextAction || (record.followupDate ? `Fazer follow-up em ${formatDate(record.followupDate)}` : 'Defina a próxima ação');
      const closedListing = record.status !== 'Vaga encerrada' && isClosedUnappliedPosting(record);
      const priority = record.priority || 'Não informada';
      const aria = [
        `Abrir vaga ${record.company || 'sem empresa'}, ${record.role || 'sem cargo'}`,
        `status ${record.status || 'não informado'}`,
        closedListing ? 'Inscrições encerradas' : '',
        `prioridade ${priority}`,
        fit !== null ? `aderência ${fit} por cento` : '',
        waitingLabel,
        timing.state !== 'none' ? timing.label : '',
        terminal ? next : `próxima ação: ${next}`
      ].filter(Boolean).join('. ');
      return `<article class="job-card">
        <button class="job-card-button" type="button" data-edit-id="${escapeHtml(record.id)}" aria-label="${escapeHtml(aria)}">
          <div class="job-identity">
            <span class="job-company">${escapeHtml(record.company || 'Empresa não informada')}</span>
            <p class="job-role">${escapeHtml(record.role || 'Cargo não informado')}</p>
          </div>
          <div class="job-meta">
            <span class="chip ${statusTone(record.status)}">${escapeHtml(record.status || 'Sem status')}</span>
            ${closedListing ? '<span class="chip warning">Inscrições encerradas</span>' : ''}
            ${waitingLabel && record.status !== 'Sem resposta' ? `<span class="chip warning">${escapeHtml(waitingLabel)}</span>` : ''}
            <span class="chip">${escapeHtml(record.source || 'Origem não informada')}</span>
            <span class="priority-label ${priorityClass(priority)}">Prioridade ${escapeHtml(priority)}</span>
            ${fit !== null ? `<span class="fit-badge">${fit}% aderência</span>` : ''}
          </div>
          <div class="job-next">
            <span>${terminal ? 'Situação' : 'Próxima ação'}</span>
            <strong>${escapeHtml(next)}</strong>
            ${timing.state !== 'none' ? `<span class="job-timing ${timing.state}">${escapeHtml(timing.label)}</span>` : ''}
          </div>
          <span class="job-open-indicator" aria-hidden="true">›</span>
        </button>
      </article>`;
    }).join('');
    const heading = `<div class="pipeline-group-heading">
      <div><h3 id="${headingId}" class="pipeline-group-title">${escapeHtml(group.title)}</h3><p>${escapeHtml(group.description)}</p></div>
      <span class="pipeline-group-count">${group.records.length}</span>
    </div>`;
    if (group.id === 'closed') {
      return `<details class="pipeline-group tone-${group.tone}" ${activeFilters ? 'open' : ''}>
        <summary class="pipeline-group-summary">
          <span class="pipeline-summary-copy"><span class="pipeline-group-title">${escapeHtml(group.title)}</span><span class="pipeline-group-description">${escapeHtml(group.description)}</span></span>
          <span class="pipeline-group-count">${group.records.length}</span>
        </summary>
        <div class="pipeline-group-list">${cards}</div>
      </details>`;
    }
    return `<section class="pipeline-group tone-${group.tone}" aria-labelledby="${headingId}">
      ${heading}
      <div class="pipeline-group-list">${cards}</div>
    </section>`;
  }).join('');

  if (!list.length) {
    const filteredEmpty = records.length > 0 && activeFilters;
    $('#emptyStateTitle').textContent = filteredEmpty ? 'Nenhuma vaga com esses filtros' : 'Seu pipeline começa aqui';
    $('#emptyStateCopy').textContent = filteredEmpty
      ? 'Remova um filtro ou ajuste a busca para ver outras oportunidades.'
      : 'Adicione a primeira oportunidade e acompanhe cada próximo passo em um só lugar.';
    $('#emptyNewBtn').hidden = filteredEmpty;
    $('#emptyClearFiltersBtn').hidden = !filteredEmpty;
  }
}

function followupRows(list) {
  return list.length ? list.map(record => {
    const timing = followupTiming(record, localToday());
    return `<button class="followup-item" type="button" data-edit-id="${escapeHtml(record.id)}" aria-label="Abrir ${escapeHtml(record.company)}, follow-up ${escapeHtml(timing.label)}">
      <span><strong>${escapeHtml(record.company)}</strong><span>${escapeHtml(record.role)}</span></span>
      <span class="followup-date ${timing.state}">${escapeHtml(timing.label)}</span>
    </button>`;
  }).join('') : '<p class="empty-inline">Nenhum follow-up pendente.</p>';
}

function renderRecommendations() {
  const button = $('#findRecommendations');
  button.disabled = Boolean(recommendationRequest);
  button.textContent = recommendationRequest ? 'Buscando…' : 'Atualizar busca';
  const saved = recommendedJobs?.length ? createPostingMatcher(records) : null;
  const linkOnly = usesSeniorQaCriteria(activeProfile());
  const now = Date.now();
  const jobs = (recommendedJobs || []).filter(job => !saved(job, {linkOnly}) && recommendationPeriod(job, now) !== Infinity)
    .sort((a, b) => recommendationPeriod(a, now) - recommendationPeriod(b, now)).slice(0, 3);
  const days = jobs.length === 3 ? recommendationPeriod(jobs[2], now) : recommendationOptions.maxAge;
  let summary = 'Até três vagas remotas alinhadas ao seu perfil, publicadas nos últimos 15 dias.';
  if (recommendedJobs !== null) {
    const count = jobs.length === 1 ? '1 oportunidade nova' : `${jobs.length} oportunidades novas`;
    summary = jobs.length ? `${count} fora do rastreador · recorte de ${days} dias.` : 'Nenhuma vaga nova no recorte atual. Ajuste o perfil ou tente de novo mais tarde.';
  }
  $('#recommendationStatus').textContent = recommendationRequest ? 'Consultando as fontes de vagas…' : [summary, recommendationNotice].filter(Boolean).join(' ');
  $('#recommendationCards').innerHTML = jobs.map(job => {
    const score = job.analysis?.overallScore;
    const fit = score == null ? 'Aderência parcial' : `Aderência de ${score}%`;
    const posted = job.postedAt?.slice(0, 10);
    const postedLabel = validDate(posted) ? formatDate(posted, true) : 'data não informada';
    const key = postingKey(job.link);
    return `<article class="opportunity-card recommendation-card" data-posting-key="${escapeHtml(key)}">
      <small>${escapeHtml(job.company)}</small>
      <h4>${escapeHtml(job.title)}</h4>
      <p class="report-note">${escapeHtml(fit)} · Publicada em ${escapeHtml(postedLabel)}</p>
      ${job.eligibility ? `<details><summary>Por que posso aplicar?</summary>${job.eligibility.criteria.map(c => `<p>${escapeHtml(c.label)} · ${escapeHtml(c.evidence)}</p>`).join('')}</details>` : ''}
      <div class="discovery-card-actions">
        <button type="button" class="text-button" data-recommendation-save>Salvar para aplicar</button>
        <button type="button" class="text-button" data-recommendation-prepare>Ver aderência</button>
        <a class="text-button" href="${escapeHtml(normalizeJobLink(job.link))}" target="_blank" rel="noopener noreferrer">Abrir anúncio ↗</a>
      </div>
    </article>`;
  }).join('');
}

function recommendationJobFromKey(key) {
  if (!key || !recommendedJobs?.length) return null;
  return recommendedJobs.find(job => postingKey(job.link) === key) || null;
}

function saveRecommendationFromDashboard(job) {
  if (!job) return;
  const saved = persistDiscoveredJobs([job]);
  if (saved) showToast(`${saved === 1 ? 'Vaga salva' : 'Vagas salvas'} em Para preparar`);
  else showToast('Esta vaga já está no rastreador.');
  renderRecommendations();
}

async function findRecommendations() {
  if (recommendationRequest) return;
  const profile = activeProfile();
  if (!session || !profile || !navigator.onLine) {
    recommendationNotice = !navigator.onLine ? 'Conecte-se à internet para buscar vagas.' : 'Entre na conta e carregue seu currículo para buscar vagas.';
    renderRecommendations();
    return;
  }
  const request = new AbortController();
  recommendationRequest = request;
  recommendationNotice = '';
  renderRecommendations();
  try {
    const found = await searchCatalogs(profile, recommendationOptions, {signal: request.signal});
    if (request.signal.aborted) return;
    if (!found.succeeded) throw new Error('Fontes indisponíveis');
    const ranked = rankPostings(found.jobs, {profile, preferences: recommendationOptions, records, limit: Infinity, includeReview: true});
    await enqueueReviewJobs(ranked, () => !request.signal.aborted);
    if (request.signal.aborted) return;
    recommendedJobs = ranked.filter(job => job.eligibility?.state !== 'review');
    if (found.failed || found.incomplete) recommendationNotice = 'Algumas fontes ou anúncios ficaram indisponíveis.';
  } catch {
    if (!request.signal.aborted) recommendationNotice = 'A busca não foi atualizada. Tente novamente.';
  } finally {
    if (recommendationRequest === request) {
      recommendationRequest = null;
      renderRecommendations();
    }
  }
}

function renderDashboard(followups) {
  renderRecommendations();
  const today = localToday();
  const closed = records.filter(isClosedUnappliedPosting);
  $('#closedPostingSection').hidden = !closed.length;
  $('#closedPostingList').innerHTML = closed.map(record => `
    <li><strong>${escapeHtml(record.role || 'Vaga sem título')}</strong>
      <span>${escapeHtml(record.company || 'Empresa não informada')} · Status atual: ${escapeHtml(record.status || 'Não informado')}</span>
    </li>`).join('');
  const overdue = followups.filter(record => record.followupDate < today);
  const dueToday = followups.filter(record => record.followupDate === today);
  const upcoming = followups.filter(record => record.followupDate > today);
  const priorityQueue = [...overdue, ...dueToday, ...upcoming].slice(0, 5);
  const prepareCount = records.filter(record => record.status === 'Para aplicar').length;
  const priorityRows = priorityQueue.map(record => {
    const timing = followupTiming(record, today);
    const tag = record.followupDate < today
      ? '<span class="feed-tag urgent">Atrasado</span>'
      : (record.followupDate === today ? '<span class="feed-tag">Hoje</span>' : '');
    return `<button class="dashboard-feed-item" type="button" data-edit-id="${escapeHtml(record.id)}" aria-label="Abrir ${escapeHtml(record.company)}, follow-up ${escapeHtml(timing.label)}">
      <span><strong>${escapeHtml(record.company)}</strong><span>${escapeHtml(record.role)}</span>${tag}</span>
      <time datetime="${record.followupDate}">${escapeHtml(timing.label)}</time>
    </button>`;
  });
  if (prepareCount) {
    const label = prepareCount === 1 ? '1 vaga pronta para aplicar' : `${prepareCount} vagas prontas para aplicar`;
    priorityRows.push(`<a class="dashboard-feed-item is-action" href="#candidaturas" data-pipeline-focus="prepare"><span><strong>${escapeHtml(label)}</strong><span>Revise na etapa Para preparar</span></span><span aria-hidden="true">→</span></a>`);
  }
  if (closed.length) {
    priorityRows.push(`<button class="dashboard-feed-item is-static" type="button" data-open-health="postingHealthPanel"><span><strong>${closed.length} anúncio${closed.length === 1 ? '' : 's'} com inscrição encerrada</strong><span>Confira na saúde dos anúncios</span></span><span aria-hidden="true">↗</span></button>`);
  }
  $('#dashboardPriorityList').innerHTML = priorityRows.length
    ? priorityRows.join('')
    : '<p class="empty-inline">Nada urgente — explore novas vagas ou revise o pipeline.</p>';

  const activity = records.flatMap(record => {
    const entries = processEvents(record).map(event => ({
      record, date: event.date, time: event.recordedAt || '',
      label: event.type === 'advance' && event.stage ? event.stage : EVENT_TYPES[event.type].label
    }));
    if (isApplication(record) && validDate(record.dateApplied)) {
      entries.push({record, date: record.dateApplied, time: '', label: 'Candidatura enviada'});
    }
    if (hasRecruiterInvitation(record) && validDate(record.dateFound)) {
      entries.push({record, date: record.dateFound, time: '', label: 'Convite de recrutador'});
    }
    if (!entries.length && !isApplication(record) && validDate(record.dateFound)) {
      entries.push({record, date: record.dateFound, time: '', label: 'Vaga adicionada'});
    }
    return entries;
  }).filter(item => item.date <= today)
    .sort((a, b) => b.date.localeCompare(a.date) || b.time.localeCompare(a.time))
    .slice(0, 8);
  $('#dashboardTimeline').innerHTML = activity.length ? activity.map(({record, date, label}) => `
    <button class="dashboard-feed-item" type="button" data-edit-id="${escapeHtml(record.id)}">
      <span><strong>${escapeHtml(record.company || record.role)}</strong><span>${escapeHtml(label)}${record.company && record.role ? ' · ' + escapeHtml(record.role) : ''}</span></span>
      <time datetime="${date}">${formatDate(date, true)}</time>
    </button>`).join('') : '<p class="empty-inline">Envios, retornos e mudanças de etapa aparecem aqui.</p>';
}

function noReplyLabel(record) {
  const days = dayDiff(record.dateApplied);
  return days > 0 ? `Sem retorno há ${days} ${days === 1 ? 'dia' : 'dias'}` : 'Sem retorno após o prazo';
}

function reportRange() {
  return {today: localToday(), from: $('#reportFrom').value, to: $('#reportTo').value};
}

function percent(count, total) {
  return total ? Math.round(count / total * 100) : 0;
}

function funnelEntries(report) {
  const {counts} = report;
  return [
    ['Vagas que avançaram', counts.advances],
    ['Vagas com entrevista realizada', counts.interviews],
    ['Propostas de contratação recebidas', counts.offers],
    ['Contratações', counts.hires]
  ];
}

function reportGroupCopy(group) {
  return `<span><strong>${escapeHtml(group.label)}</strong>
    <small>${group.applications} ${group.applications === 1 ? 'envio' : 'envios'} · ${group.replies} com retorno</small></span>
    <strong class="report-rate">${group.advances}<small>com avanço</small></strong>`;
}

function renderSearchReport() {
  if ($('#searchReport').hidden) return;
  const range = reportRange();
  const filtered = Boolean(range.from || range.to);
  const invalid = Boolean(range.from && range.to && range.from > range.to);
  const report = summarizeSearch(records, range);
  $('#clearReportDates').hidden = !filtered;
  $('#reportTo').setAttribute('aria-invalid', String(invalid));
  let period = 'Todo o período';
  if (range.from && range.to) period = `${formatDate(range.from)} – ${formatDate(range.to)}`;
  else if (range.from) period = `Desde ${formatDate(range.from)}`;
  else if (range.to) period = `Até ${formatDate(range.to)}`;
  $('#reportPeriodLabel').textContent = period;
  const empty = !report.applications && !report.recruiterInvites;
  $('#reportData').hidden = invalid || empty;
  const messages = [];
  if (invalid) messages.push('A data final deve ser igual ou posterior à data inicial.');
  else if (empty) messages.push(filtered ? 'Nenhum convite ou candidatura neste período.' : 'Registre um convite de recrutador ou envie sua primeira candidatura para acompanhar os resultados.');
  if (!invalid && report.undated) messages.push(`${report.undated} ${report.undated === 1 ? 'candidatura sem data de envio' : 'candidaturas sem data de envio'} ${filtered ? 'fora deste período.' : 'no total.'}`);
  $('#reportMessage').textContent = messages.join(' ');
  if (invalid || empty) {
    $('#reportBrief').textContent = empty && !invalid
      ? 'Métricas de envio, retorno e funil aparecem aqui depois do primeiro convite ou candidatura.'
      : '';
    return;
  }
  const {applications, companies, replies} = report;
  $('#reportBrief').textContent = 'Balanço do período selecionado — detalhes nos painéis abaixo.';
  $('#reportMetrics').innerHTML = [
    ['Taxa de retorno', applications ? `${percent(replies, applications)}%` : '—', applications ? `${replies} de ${applications} envios` : 'Sem envios no período'],
    ['Candidaturas enviadas', applications, `${companies} ${companies === 1 ? 'empresa' : 'empresas'}`],
    ['Convites de recrutadores', report.recruiterInvites, 'contato iniciado pelo recrutador']
  ].map(([label, value, detail], index) => `<article class="dash-kpi${index === 0 ? ' dash-kpi-primary' : ''}"><span class="dash-kpi-label">${label}</span><strong class="dash-kpi-value">${value}</strong><p class="dash-kpi-detail">${detail}</p></article>`).join('');
  $('#reportApplicationDetails').hidden = !applications;
  if (!applications) return;
  $('#reportFunnel').innerHTML = funnelEntries(report).map(([label, count]) => {
    const rate = percent(count, applications);
    return `<li><div><span>${label}</span><strong>${count}</strong></div>
      <div class="report-bar" aria-hidden="true"><span style="width:${rate}%"></span></div></li>`;
  }).join('');
  $('#reportStages').innerHTML = PROCESS_STAGES.map(stage => `<div><dt>${stage}</dt><dd>${report.stageCounts[stage]}</dd></div>`).join('');
  const responses = [];
  const pending = [];
  for (const [key, label] of REPORT_COUNTS) {
    const count = report.counts[key];
    const row = `<div><dt>${label}</dt><dd>${count}</dd></div>`;
    if (key === 'waiting' || key === 'overdue') pending.push(row);
    else if (count) responses.push(row);
  }
  $('#reportResponses').innerHTML = responses.join('');
  $('#reportPending').innerHTML = pending.join('');
  $('#reportResponseNote').textContent = responses.length ? 'Uma vaga pode ter vários retornos. Confirmações de recebimento ficam fora da taxa de retorno.' : 'Nenhum retorno registrado no período.';
  $('#reportRejectionTotal').textContent = report.counts.rejections;
  $('#reportNoRejections').hidden = Boolean(report.rejections.length);
  $('#reportRejections').innerHTML = report.rejections.map(({stage, count}) => `<div><dt>${escapeHtml(stage)}</dt><dd>${count}</dd></div>`).join('');
  $('#sourceStats').className = 'source-list dashboard-feed';
  $('#sourceStats').innerHTML = report.sources.map(group => group.label === 'Origem não informada'
    ? `<div class="source-item">${reportGroupCopy(group)}</div>`
    : `<button class="source-item" type="button" data-source-value="${escapeHtml(group.label)}">${reportGroupCopy(group)}</button>`).join('');
  $('#reportResumes').innerHTML = report.resumes.map(group => `<li>${reportGroupCopy(group)}</li>`).join('');
  $('#reportResumeSummary').textContent = `${report.sentResumes} ${report.sentResumes === 1 ? 'envio de currículo' : 'envios de currículo'} · ${report.withResumeVersion} com versão registrada`;
}

function downloadSearchReport() {
  const range = reportRange();
  const report = summarizeSearch(records, range);
  const rows = [
    ['Balanço da busca', 'Convites e candidaturas no período'],
    ['De', range.from || 'Sem limite'], ['Até', range.to || 'Sem limite'],
    ['Calculado em', range.today], ['Empresas únicas', report.companies],
    ['Convites de recrutadores (pela data encontrada)', report.recruiterInvites],
    ['Currículos enviados', report.sentResumes], ['Envios com versão registrada', report.withResumeVersion],
    ['Candidaturas com retorno', report.replies], ['Taxa de retorno (%)', report.applications ? percent(report.replies, report.applications) : ''],
    ['Candidaturas sem data', report.undated], [],
    ['Marco', 'Vagas', '% dos envios'],
    ['Candidaturas enviadas', report.applications, report.applications ? 100 : ''],
    ...funnelEntries(report).map(([label, count]) => [label, count, report.applications ? percent(count, report.applications) : '']), [],
    ['Etapa alcançada', 'Vagas'], ...PROCESS_STAGES.map(stage => [stage, report.stageCounts[stage]]), [],
    ['Tipo de retorno', 'Vagas'], ...REPORT_COUNTS.map(([key, label]) => [label, report.counts[key]]), [],
    ['Etapa da rejeição', 'Vagas'],
    ...report.rejections.map(({stage, count}) => [stage, count]), []
  ];
  for (const [label, groups] of [['Origem', report.sources], ['Versão do currículo', report.resumes]]) {
    rows.push([label, 'Envios', 'Com retorno', 'Com avanço', '% com avanço']);
    for (const group of groups) rows.push([group.label, group.applications, group.replies, group.advances, percent(group.advances, group.applications)]);
    rows.push([]);
  }
  const safeCell = value => {
    const text = String(value);
    return `"${(/^[\s]*[=+@-]/.test(text) ? "'" + text : text).replaceAll('"', '""')}"`;
  };
  const csv = rows.map(row => row.map(safeCell).join(';')).join('\r\n');
  download(`balanco-da-busca-${range.today}.csv`, `\ufeff${csv}`, 'text/csv;charset=utf-8');
}

function updateFilterCount() {
  const count = ['statusFilter', 'sourceFilter', 'responseFilter', 'priorityFilter'].filter(id => $(`#${id}`).value).length;
  $('#filterCount').hidden = count === 0;
  $('#filterCount').textContent = count;
}

function companyAvatar(name) {
  const words = name.split(' ');
  const initials = words.length > 1 ? words[0][0] + words.at(-1)[0] : name.slice(0, 2);
  const tone = Array.from(name).reduce((sum, letter) => sum + letter.codePointAt(0), 0) % 4;
  return `<span class="company-avatar" data-tone="${tone}" aria-hidden="true">${escapeHtml(initials.toLocaleUpperCase('pt-BR'))}</span>`;
}

function companyHistoryItem(date, label, note) {
  const when = validDate(date) ? `<time datetime="${date}">${formatDate(date, true)}</time>` : '<span>Sem data</span>';
  return `<li>${when}<div><strong>${escapeHtml(label)}</strong>${note ? `<p>${escapeHtml(note)}</p>` : ''}</div></li>`;
}

function companyJobRow(record, facts) {
  const prior = record.processBaseline || record;
  const events = processEvents(record).reverse();
  const history = events.map(event => {
    const label = event.type === 'rejected' && event.stage
      ? (event.stage === 'Aplicada' ? 'Rejeição antes de avançar' : 'Rejeição na etapa de ' + event.stage)
      : [EVENT_TYPES[event.type].label, event.stage].filter(Boolean).join(' · ');
    return companyHistoryItem(event.date, [label, event.reason].filter(Boolean).join(' · '), event.note);
  });
  const legacy = [prior.status === 'Confirmação recebida' && prior.status,
    ['Resposta positiva', 'Resposta negativa'].includes(prior.response) && prior.response].filter(Boolean).join(' · ');
  const legacyCovered = events.some(event => validDate(prior.responseDate) && event.date === prior.responseDate
    && (legacy === 'Resposta negativa' && ['rejected', 'cancelled'].includes(event.type)
      || legacy === 'Confirmação recebida' && event.type === 'confirmation'));
  if (legacy && !legacyCovered) history.push(companyHistoryItem(prior.responseDate, legacy));
  const status = record.status || 'Aplicada';
  return `<li class="company-job"><button class="company-role" type="button" data-edit-id="${escapeHtml(record.id)}">${escapeHtml(record.role || 'Vaga sem título')}</button>
    <p class="company-sent">${validDate(record.dateApplied) ? 'Enviada em ' + formatDate(record.dateApplied) : 'Envio sem data registrada'}</p>
    <div class="company-state"><span>Situação atual</span><strong class="chip ${statusTone(status)}">${escapeHtml(status)}</strong></div>
    ${history.length ? `<ul class="company-history" aria-label="Última atualização">${history[0]}</ul>`
      : `<p class="company-sent">${facts.replied || facts.confirmations ? 'Retorno registrado sem detalhes.' : 'Sem retorno registrado.'}</p>`}
    ${history.length > 1 ? `<details class="company-log"><summary>Histórico anterior (${history.length - 1})</summary><ul class="company-history">${history.slice(1).join('')}</ul></details>` : ''}
    </li>`;
}

function renderCompanies() {
  const cards = $('#companyCards');
  if (activeView !== 'companies') {
    cards.replaceChildren();
    return;
  }
  const filters = Object.fromEntries(new FormData($('#companyFilters')));
  const {companies, count, replies, totalApplications} = summarizeCompanies(records, filters, localToday());
  $('#companyClear').hidden = !Object.values(filters).some(value => value.trim());
  let summary = '';
  if (filters.from && filters.to && filters.from > filters.to) summary = 'A data final deve ser igual ou posterior à inicial.';
  else if (!totalApplications) summary = 'As empresas aparecerão aqui após o primeiro envio.';
  else if (!companies.length) summary = 'Nenhuma candidatura corresponde aos filtros.';
  setMetric('company-count', companies.length);
  setMetric('company-applications', count);
  setMetric('company-replies', `${replies} com retorno`);
  setMetric('company-rate', count ? `${percent(replies, count)}%` : '—');
  if (!totalApplications) {
    $('#companiesBrief').textContent = 'Histórico por empresa após o primeiro envio de candidatura.';
  } else if (filters.from && filters.to && filters.from > filters.to) {
    $('#companiesBrief').textContent = summary;
  } else {
    $('#companiesBrief').textContent = 'Use os filtros para refinar empresas e candidaturas.';
  }
  $('#companySummary').textContent = summary;
  cards.innerHTML = companies.map(group => {
    return `<article class="company-card"><header>${companyAvatar(group.name)}<div><h3>${escapeHtml(group.name)}</h3>
      <small>${group.jobs.length} ${group.jobs.length === 1 ? 'candidatura' : 'candidaturas'}</small></div></header>
      <ul class="company-jobs">${group.jobs.map(({record, facts}) => companyJobRow(record, facts)).join('')}</ul></article>`;
  }).join('');
}

function render() {
  const followups = records.filter(hasPendingFollowup).sort((a, b) => a.followupDate.localeCompare(b.followupDate));
  renderMetrics(followups);
  renderJobs();
  $('#followupList').innerHTML = followupRows(followups);
  renderDashboard(followups);
  renderCompanies();
  renderSearchReport();
  updateFilterCount();
  jobDiscovery.search?.refresh();
  if (activeView === 'applied') jobDiscovery.applied?.activate();
  if (profileDialog.open) refreshAnalysisDuplicate();
}

function renderJobProcess(record) {
  const applied = isApplication(record);
  $('#processSummary').hidden = !applied;
  $('#jobStatusRow').hidden = processEvents(record).length > 0;
  $('#jobHistory').hidden = !applied;
  if (!applied) return;
  const status = record.status || 'Aplicada';
  $('#processStatus').className = `chip ${statusTone(status)}`;
  $('#processStatus').textContent = status;
  const facts = resultFacts(record, localToday());
  $('#processWaiting').hidden = !facts.overdue && !facts.waiting;
  $('#processWaiting').textContent = facts.overdue ? noReplyLabel(record) : 'Aguardando primeiro retorno';
  const events = processEvents(record).reverse();
  const prior = record.processBaseline || record;
  const legacy = ['Resposta positiva', 'Resposta negativa'].includes(prior.response);
  const legacyDate = typeof prior.responseDate === 'string' && Number.isFinite(Date.parse(prior.responseDate + 'T12:00:00'))
    ? ` · ${formatDate(prior.responseDate)}` : '';
  $('#historyLegacy').hidden = !legacy;
  $('#historyLegacy').textContent = legacy ? `Registro anterior: ${prior.response.toLowerCase()}${legacyDate}` : '';
  $('#historyEmpty').hidden = events.length > 0;
  $('#historyList').innerHTML = events.map(event => {
    const label = EVENT_TYPES[event.type].label;
    const stage = event.type === 'rejected' ? processStageLabel(event.stage) : event.stage;
    const details = [stage, event.type === 'rejected' && event.reason].filter(Boolean).join(' · ');
    return `<li><div><time datetime="${event.date}">${formatDate(event.date)}</time><strong>${label}</strong>
      ${details ? `<small>${escapeHtml(details)}</small>` : ''}
      ${event.note ? `<p>${escapeHtml(event.note)}</p>` : ''}</div>
      <button class="text-button" type="button" data-history-id="${escapeHtml(event.id)}" aria-label="Editar ${label} de ${formatDate(event.date)}">Editar</button></li>`;
  }).join('');
}

function renderEventFields() {
  const type = $('#eventType').value;
  const stages = type === 'interview' ? INTERVIEW_STAGES : type === 'rejected' ? REJECTION_STAGES : PROCESS_STAGES;
  $('#eventStageRow').hidden = !['advance', 'interview', 'rejected'].includes(type);
  $('#eventReasonRow').hidden = type !== 'rejected';
  populateSelect('eventStage', stages, type === 'rejected' ? 'Usar etapa do histórico' : 'Escolha a etapa');
  for (const option of $('#eventStage').options) {
    if (option.value === 'Aplicada') option.textContent = processStageLabel(option.value);
  }
}

function closeEventEditor() {
  editingEventId = '';
  $('#eventEditor').hidden = true;
  $('#eventDate').disabled = true;
  $('#eventError').hidden = true;
  $('#openEventEditor').setAttribute('aria-expanded', 'false');
}

function openEventEditor(event) {
  editingEventId = event?.id || '';
  $('#eventEditorTitle').textContent = event ? 'Editar retorno' : 'Registrar retorno';
  $('#saveEventBtn').textContent = event ? 'Salvar alteração' : 'Registrar e salvar';
  $('#eventType').value = event?.type || '';
  const dateField = $('#eventDate');
  dateField.disabled = false;
  dateField.max = localToday();
  dateField.min = $('#dateApplied').value;
  dateField.value = event?.date || localToday();
  renderEventFields();
  $('#eventStage').value = event?.stage || '';
  $('#eventReason').value = event?.reason || '';
  $('#eventNote').value = event?.note || '';
  $('#eventError').hidden = true;
  $('#eventEditor').hidden = false;
  $('#openEventEditor').setAttribute('aria-expanded', 'true');
  $('#eventType').focus();
}

function reviewLocked(record) {
  return record?.status === 'A confirmar' || (record?.status === 'Descartada' && record.reviewHistory?.some(event =>
    event.answers.some(answer => answer.state === 'excluded')));
}

function renderReviewQueue() {
  const queued = records.filter(record => record.status === 'A confirmar');
  $('#reviewQueue').innerHTML = queued.map(record => `<button type="button" class="dashboard-feed-item" data-review-id="${escapeHtml(record.id)}">
    <span><strong>${escapeHtml(record.company)} · ${escapeHtml(record.role)}</strong><span>${escapeHtml(record.nextAction)}</span></span>
    <span>Ver critérios</span></button>`).join('') || '<p class="empty-inline">Nenhuma vaga aguarda confirmação.</p>';
}

function openReview(record) {
  if (!Array.isArray(record?.reviewHistory) || !record.postingEligibility?.criteria) return;
  const dialog = $('#reviewDialog');
  const form = $('#reviewForm');
  form.reset();
  form.dataset.recordId = record.id;
  $('#reviewJobName').textContent = [record.company, record.role, record.status].join(' · ');
  const canEdit = ['A confirmar', 'Para aplicar', 'Descartada'].includes(record.status) && !isApplication(record);
  $('#reviewCriteria').innerHTML = reviewCriteria(record).map(c => {
    const label = escapeHtml(c.label);
    const state = escapeHtml(answerLabels[c.state]);
    const select = canEdit ? `<label>Resultado para ${label}<select data-review-answer="${label}">
      <option value="">Manter · ${state}</option>
      ${Object.entries(answerLabels).map(([key, value]) => `<option value="${key}">${value}</option>`).join('')}
      </select></label>` : '';
    const original = record.postingEligibility.criteria.find(item => item.label === c.label);
    const answer = c.evidence !== original.evidence ? `<p>Confirmação: ${escapeHtml(c.evidence)}</p>` : '';
    return `<div class="analysis-list-card"><strong>${label} · ${state}</strong><p>Anúncio: ${escapeHtml(original.evidence)}</p>${answer}${select}</div>`;
  }).join('');
  $('#reviewReply').hidden = !canEdit;
  $('#reviewReply').disabled = !canEdit;
  $('#reviewDate').max = $('#reviewDate').value = localToday();
  $('#reviewError').hidden = true;
  $('#reviewHistory').innerHTML = [...record.reviewHistory].reverse().map(event => `<li><div>
    <strong>${escapeHtml(event.source)}</strong><time>${escapeHtml(formatDate(event.date))}</time>
    <p>${escapeHtml(event.response)}</p><small>${event.answers.map(a => escapeHtml(a.label) + ' · ' + escapeHtml(answerLabels[a.state])).join(' / ')}</small>
    </div></li>`).join('') || '<li>Nenhuma resposta registrada.</li>';
  if (!dialog.open) dialog.showModal();
}

function saveReviewReply(event) {
  event.preventDefault();
  const record = records.find(item => item.id === $('#reviewForm').dataset.recordId);
  const answers = $$('#reviewCriteria select').filter(input => input.value).map(input =>
    ({label: input.dataset.reviewAnswer, state: input.value}));
  try {
    const updated = registerReview(record, {
      date: $('#reviewDate').value, response: $('#reviewResponse').value, source: $('#reviewSource').value, answers
    }, {id: uid(), now: new Date().toISOString(), today: localToday()});
    saveRecord(updated, 'Resposta salva · ' + updated.status, {reviewReply: true});
    $('#reviewDialog').close();
    if (jobDialog.open && $('#id').value === updated.id) {
      const options = reviewLocked(updated) ? [updated.status] : ['Vaga salva', 'Avaliando', 'Para aplicar', 'Aplicada', 'Descartada'];
      populateSelect('status', options);
      $('#status').value = updated.status;
      $('#nextAction').value = updated.nextAction;
      $('#prepareEmailBtn').hidden = reviewLocked(updated);
      updateApplicationDateField();
    }
  } catch (error) {
    $('#reviewError').textContent = error.message;
    $('#reviewError').hidden = false;
  }
}

function openJobForm(record = null, {focusHistory = false} = {}) {
  jobForm.reset();
  $('#dateApplied').setCustomValidity('');
  closeEventEditor();
  const defaults = {
    id: '', company: '', role: '', jobLink: '', dateFound: localToday(), priority: 'Média', source: 'LinkedIn', sourceDetail: '', contact: '', contactEmail: '',
    dateApplied: '', status: 'Vaga salva', response: 'Não se aplica', responseDate: '', lastInteraction: '', followupDate: '', fit: '', resumeUsed: UNSPECIFIED_RESUME,
    nextAction: '', arrangement: '', contract: 'Não informado', salary: '', currency: 'Não informado', notes: '', jobDescription: ''
  };
  const data = {...defaults, ...(record || {})};
  data.resumeUsed = resumeVersionLabel(data.resumeUsed);
  const statusOptions = reviewLocked(record) ? [record.status] : isApplication(record) ? OPTIONS.status.filter(value => value !== 'A confirmar') : ['Vaga salva', 'Avaliando', 'Para aplicar', 'Aplicada', 'Descartada'];
  populateSelect('status', statusOptions);
  ensureSelectValue($('#status'), data.status);
  for (const [key, value] of Object.entries(data)) {
    const field = jobForm.elements.namedItem(key);
    if (field) {
      if (key === 'resumeUsed') ensureSelectValue(field, value);
      field.value = value ?? '';
    }
  }
  $('#jobDialogTitle').textContent = record?.id ? 'Editar vaga' : 'Nova vaga';
  const checkedOn = validDate(record?.postingCheckedAt?.slice(0, 10));
  const publishedOn = validDate(record?.postingDate);
  const verification = $('#postingVerification');
  delete verification.dataset.error;
  verification.hidden = !checkedOn && !publishedOn;
  const verificationText = checkedOn && (record.postingVerification === 'published'
    ? `Constava na lista pública de vagas ativas em ${formatDate(checkedOn)}.`
    : `Link processado em ${formatDate(checkedOn)}. Situação da candidatura a confirmar.`);
  verification.textContent = [publishedOn && `Publicada em ${formatDate(publishedOn)}.`, verificationText].filter(Boolean).join(' ');
  renderPostingCheck(record);
  $('#openJobReview').hidden = !Array.isArray(record?.reviewHistory);
  $('#deleteJobBtn').hidden = !record?.id;
  $('#prepareEmailBtn').hidden = !record?.id || reviewLocked(record);
  $('#prepareSavedJobBtn').hidden = !record?.jobDescription || !activeProfile();
  updateApplicationDateField();
  renderJobProcess(record);
  if (!jobDialog.open) {
    jobDialog.showModal();
    jobForm.querySelector('.dialog-body').scrollTop = 0;
  }
  if (focusHistory) $('#historyTitle').focus();
  else $('#company').focus();
}

function renderPostingCheck(record) {
  const eligible = canCheckPosting(record) && canCheckPosting({...record, status: $('#status').value});
  $('#manualPostingPanel').hidden = !record?.id || (!eligible && !record.postingHistory?.length);
  $('#checkOnePosting').hidden = !eligible;
  $('#manualPostingStatus').hidden = !eligible;
  if (!record?.id) return;
  const link = $('#jobLink').value.trim();
  const changed = link !== (record.jobLink || '').trim();
  $('#checkOnePosting').disabled = !eligible || Boolean(postingRun) || !link || changed;
  const check = record.postingCheck;
  $('#manualPostingStatus').textContent = !link ? 'Sem link.' : changed ? 'Salve o novo link para verificá-lo.'
    : check?.link === record.jobLink ? [postingLabels[check.state], postingReasons[check.reason], formatDate(check.at.slice(0, 10))].filter(Boolean).join(' · ')
    : 'Anúncio ainda não verificado manualmente.';
  const history = record.postingHistory || [];
  $('#manualPostingHistory').hidden = !history.length;
  $('#manualPostingHistory ul').replaceChildren(...history.slice().reverse().map(entry => {
    const li = document.createElement('li');
    li.textContent = [formatDate(entry.at.slice(0, 10)), postingLabels[entry.state], entry.to && entry.from + ' → ' + entry.to].filter(Boolean).join(' · ');
    return li;
  }));
}

async function verifySavedPostings(single) {
  if (postingRun) return;
  const selected = single ? records.find(r => r.id === $('#id').value) : null;
  if (single && (!canCheckPosting(selected) || $('#checkOnePosting').disabled)) return;
  const targets = single ? [selected] : records.filter(canCheckPosting);
  const links = targets.filter(r => r.jobLink?.trim()).map(({id, jobLink}) => ({id, jobLink}));
  const status = single ? $('#manualPostingStatus') : $('#batchCheckStatus');
  if (!links.length) {
    status.textContent = targets.length ? `${targets.length} sem link para verificar.` : 'Nenhuma vaga pendente para verificar.';
    return;
  }
  if (!navigator.onLine) {
    status.textContent = 'Conecte-se à internet para verificar os anúncios.';
    return;
  }
  if (single && links[0].jobLink.trim() !== $('#jobLink').value.trim()) return;
  const controller = new AbortController();
  postingRun = controller;
  $('#checkAllPostings').disabled = true;
  $('#checkOnePosting').disabled = true;
  status.textContent = 'Verificando anúncios…';
  let done = 0;
  try {
    const results = await mapLimited(links, 3, async target => {
      controller.signal.throwIfAborted();
      const current = records.find(r => r.id === target.id);
      if (!canCheckPosting(current) || current.jobLink !== target.jobLink) return;
      const result = await checkPostingDetail(target.jobLink, {signal: controller.signal});
      if (!single && !controller.signal.aborted) status.textContent = `Verificados ${++done} de ${links.length} anúncios…`;
      return {target, ...result, at: new Date().toISOString()};
    });
    if (postingRun !== controller) return;
    const counts = {open: 0, closed: 0, unknown: 0};
    const reasons = new Map();
    const updates = new Map();
    for (const {value} of results) {
      if (!value) continue;
      const {target, state, reason, at} = value;
      const current = records.find(r => r.id === target.id);
      if (!canCheckPosting(current) || current.jobLink !== target.jobLink) continue;
      const updated = applyPostingCheck(current, state, at, reason);
      if (reason) reasons.set(reason, (reasons.get(reason) || 0) + 1);
      updates.set(current.id, updated);
      counts[state]++;
      if (jobDialog.open && $('#id').value === current.id && $('#status').value === current.status && updated.status !== current.status) {
        ensureSelectValue($('#status'), updated.status);
        $('#status').value = updated.status;
        updateApplicationDateField();
        if ($('#nextAction').value === current.nextAction) $('#nextAction').value = updated.nextAction;
        if ($('#followupDate').value === current.followupDate) $('#followupDate').value = updated.followupDate;
      }
    }
    if (updates.size) {
      records = records.map(r => updates.get(r.id) || r);
      for (const [id, record] of updates) {
        const pending = outbox.find(item => item.id === id);
        if (pending) outbox = outbox.filter(item => item !== pending);
        outbox.push({...pending, op: 'upsert', id, record, postingCheckOnly: !pending || pending.postingCheckOnly === true});
      }
      saveLocalRecords();
      saveOutbox();
      render();
      void flushOutbox();
    }
    if (!single) {
      const countLabel = (n, singular) => `${n} ${singular}${n === 1 ? '' : 's'}`;
      const details = [...reasons].map(([reason, n]) => `${postingReasons[reason]} (${n})`).join(', ');
      status.textContent = [countLabel(counts.open, 'aberta'), countLabel(counts.closed, 'encerrada'),
        countLabel(counts.unknown, 'inconclusiva') + (details ? ' (' + details + ')' : ''), `${targets.length - links.length} sem link`].join(' · ') + '.';
    }
  } finally {
    if (postingRun === controller) {
      postingRun = null;
      $('#checkAllPostings').disabled = false;
      if (jobDialog.open) renderPostingCheck(records.find(r => r.id === $('#id').value));
    }
  }
}

function updateApplicationDateField() {
  const status = $('#status').value;
  const previous = records.find(record => record.id === jobForm.elements.namedItem('id').value);
  $('#dateApplied').disabled = (status === 'Vaga encerrada' || isPreparingStatus(status)) && !hasPriorSubmission(previous, status);
  if ($('#dateApplied').disabled) $('#dateApplied').value = '';
}

function recordFromForm() {
  const fields = Object.fromEntries(new FormData(jobForm).entries());
  const previous = records.find(item => item.id === fields.id);
  const record = {...previous, ...fields};
  record.id = record.id || uid();
  if (reviewLocked(previous)) record.status = previous.status;
  if (processEvents(previous).length) {
    record.status = previous.status;
    record.response = previous.response;
    record.responseDate = previous.responseDate;
    record.dateApplied ||= previous.dateApplied;
  }
  record.fit = String(fitPercentage(record.fit) ?? '');
  record.updatedAt = new Date().toISOString();
  return applicationFormRecord(record, previous, {
    today: localToday(),
    followupDate: isTerminal(record) ? '' : addDays(record.dateApplied || localToday(), 7)
  });
}

function submitJob(event) {
  event.preventDefault();
  if (!jobForm.reportValidity()) return;
  const record = recordFromForm();
  const latest = records.find(item => item.id === record.id);
  const duplicate = record.jobLink !== latest?.jobLink
    ? trackedPostingForLink(record.jobLink, record.id)
    : undefined;
  const excluded = !latest && isSylisionPosting(record);
  const warning = duplicate ? trackedPostingMessage(duplicate) : (excluded ? SYLISION_EXCLUSION : '');
  if (warning) {
    const verification = $('#postingVerification');
    verification.hidden = false;
    verification.dataset.error = 'true';
    verification.textContent = warning;
    verification.focus();
    return;
  }
  const logEvent = !$('#eventEditor').hidden && (editingEventId || $('#eventType').value || event.submitter?.id === 'saveEventBtn');
  const earlier = processEvents(record)[0];
  if (earlier && record.dateApplied && record.dateApplied > earlier.date) {
    $('#dateApplied').setCustomValidity('A candidatura deve ser anterior ou igual ao primeiro retorno registrado.');
    $('#dateApplied').reportValidity();
    return;
  }
  if (!logEvent) {
    saveRecord(record);
    if (event.submitter?.id === 'prepareEmailBtn') {
      openJobForm(record);
      openJobEmail(record);
    } else jobDialog.close();
    return;
  }
  const draft = {
    id: editingEventId, type: $('#eventType').value, date: $('#eventDate').value,
    stage: $('#eventStage').value, reason: $('#eventReason').value, note: $('#eventNote').value
  };
  const result = recordProcessEvent(record, draft, {today: localToday(), id: uid(), timestamp: record.updatedAt});
  if (result.error) {
    $('#eventError').textContent = result.error;
    $('#eventError').hidden = false;
    if (result.field) $(`#${result.field}`).focus();
    return;
  }
  if (!draft.id && draft.date >= (latest?.lastInteraction || '') && !['confirmation', 'reopened'].includes(draft.type)) {
    if (result.record.followupDate === latest?.followupDate || !$('#followupDate').value) result.record.followupDate = '';
  }
  saveRecord(result.record, draft.id ? 'Retorno atualizado' : 'Retorno registrado');
  openJobForm(result.record, {focusHistory: true});
  if (event.submitter?.id === 'prepareEmailBtn') openJobEmail(result.record);
}

function emailFields() {
  return {
    to: $('#emailTo').value.trim(),
    language: $('#emailLanguage').value,
    subject: $('#emailSubject').value,
    body: $('#emailBody').value
  };
}

function generateJobEmail() {
  const record = records.find(item => item.id === emailJobId);
  if (!record) return;
  const draft = buildJobEmail({
    record,
    profile: activeProfile(),
    candidateName: activeProfile()?.name || session?.user?.user_metadata?.full_name || '',
    language: $('#emailLanguage').value
  });
  $('#emailSubject').value = draft.subject;
  $('#emailBody').value = draft.body;
  updateEmailLinks();
}

function updateEmailLinks() {
  const links = jobEmailLinks(emailFields());
  $('#emailTo').setCustomValidity($('#emailTo').value.trim() && !links ? 'Informe um único e-mail válido.' : '');
  for (const [id, url] of [['openEmailApp', links?.mailto], ['openGmail', links?.gmail]]) {
    const link = $(`#${id}`);
    if (url) link.href = url;
    else link.removeAttribute('href');
  }
}

function openJobEmail(record) {
  emailJobId = record.id;
  emailForm.reset();
  $('#emailJobContext').textContent = `${record.role} · ${record.company}`;
  $('#emailStatus').textContent = '';
  $('#emailConfirmation').hidden = isApplication(record) || isTerminal(record);
  const draft = record.applicationEmail || buildJobEmail({
    record,
    profile: activeProfile(),
    candidateName: activeProfile()?.name || session?.user?.user_metadata?.full_name || ''
  });
  $('#emailTo').value = record.contactEmail || draft.to || '';
  $('#emailLanguage').value = draft.language === 'en' ? 'en' : 'pt-BR';
  $('#emailSubject').value = draft.subject || '';
  $('#emailBody').value = draft.body || '';
  updateEmailLinks();
  emailDialog.showModal();
  if ($('#emailTo').value) $('#emailSubject').focus();
  else $('#emailTo').focus();
}

function saveJobEmail() {
  const record = records.find(item => item.id === emailJobId);
  if (!record) return null;
  const draft = emailFields();
  const updated = {...record, contactEmail: draft.to, applicationEmail: draft, updatedAt: new Date().toISOString()};
  saveRecord(updated, 'Rascunho de e-mail salvo');
  // Keep the underlying editor aligned so its next save preserves the recipient.
  $('#contactEmail').value = draft.to;
  return updated;
}

function prepareEmailLink(event) {
  updateEmailLinks();
  if (!emailForm.reportValidity() || !saveJobEmail()) {
    event.preventDefault();
    return;
  }
  $('#emailStatus').textContent = 'Revise a mensagem e anexe o currículo. Após enviar, confirme o envio aqui.';
}

function confirmEmailSent() {
  const record = records.find(item => item.id === emailJobId);
  if (!record || isApplication(record) || isTerminal(record)) return;
  const today = localToday();
  const updated = {
    ...record,
    ...applicationFormDefaults(today, addDays(today, 7)),
    contactEmail: $('#emailTo').value.trim(),
    applicationEmail: emailFields(),
    updatedAt: new Date().toISOString()
  };
  if (!emailForm.reportValidity()) return;
  saveRecord(updated, 'Envio registrado. Follow-up em 7 dias.');
  emailDialog.close();
  openJobForm(updated);
}

function queueMutation(mutation) {
  outbox = outbox.filter(item => item.id !== mutation.id);
  outbox.push(mutation);
  saveOutbox();
  void flushOutbox();
}

function saveRecord(record, message, {reviewReply = false} = {}) {
  const index = records.findIndex(item => item.id === record.id);
  if (index >= 0) records[index] = record; else records.push(record);
  saveLocalRecords();
  const pending = outbox.find(item => item.id === record.id);
  const onlyReply = reviewReply && (!pending || pending.reviewReplyOnly || pending.reviewDiscoveryOnly);
  queueMutation({op: 'upsert', id: record.id, record, ...(onlyReply ? {reviewReplyOnly: true} : {})});
  render();
  showToast(message || (index >= 0 ? 'Vaga atualizada' : 'Vaga adicionada'));
}

function persistDiscoveredJobs(jobs, dateApplied) {
  const today = localToday();
  const updatedAt = new Date().toISOString();
  const updated = new Map();
  if (dateApplied) {
    for (const job of jobs) {
      const record = records.find(item => item.id === job.id);
      if (!record || record.status === 'A confirmar' || record.status === 'Descartada' || !isPreparingStatus(record.status) || isApplication(record)) continue;
      updated.set(record.id, applicationFormRecord({
        ...record, status: 'Aplicada', dateApplied, updatedAt
      }, record, {today, followupDate: addDays(dateApplied, 7)}));
    }
  } else {
    const profile = activeProfile();
    for (const job of jobs) {
      if (isSylisionPosting(job) || existingPosting(job, records) || existingPosting(job, [...updated.values()])) continue;
      if (!job.title?.trim() || !job.company?.trim() || !job.link) continue;
      if (usesSeniorQaCriteria(profile) && evaluateSeniorQa(job, workMode(job)).state !== 'eligible') continue;
      const id = uid();
      updated.set(id, recordFromDiscoveredPosting(job, {id, profile, today, updatedAt}));
    }
  }
  return persistJobBatch(updated);
}

async function enqueueReviewJobs(jobs, currentScope) {
  const owner = session?.user.id;
  const profile = activeProfile();
  if (!owner || !usesSeniorQaCriteria(profile)) return 0;
  const saved = createPostingMatcher(records);
  const candidates = jobs.filter(job => job.title?.trim() && job.company?.trim() && postingKey(job.link) &&
    !saved(job, {linkOnly:true}) && !isSylisionPosting(job) && !job.closed && !(Date.parse(job.expiresAt) <= Date.now()) &&
    discoveryEligibility(job, saved).state === 'review');
  const ids = await Promise.all(candidates.map(job => reviewJobId(owner, postingKey(job.link))));
  if (owner !== session?.user?.id || !currentScope()) return 0;
  const updated = new Map();
  const alreadySaved = createPostingMatcher(records);
  const today = localToday();
  candidates.forEach((job,i) => {
    if (alreadySaved(job, {linkOnly:true}) || existingPosting(job, [...updated.values()], {linkOnly:true})) return;
    const decision = discoveryEligibility(job, alreadySaved);
    if (decision.state !== 'review') return;
    const record = recordFromDiscoveredPosting(job, {id: ids[i], profile, today});
    updated.set(record.id, startReview({...record, postingEligibility: decision}));
  });
  return persistJobBatch(updated, true);
}

function persistJobBatch(updated, discoveryOnly = false) {
  if (!updated.size) return 0;
  const current = new Map(records.map(record => [record.id, record]));
  for (const [id, record] of updated) current.set(id, record);
  records = [...current.values()];
  outbox = outbox.filter(item => !updated.has(item.id));
  outbox.push(...Array.from(updated, ([id, record]) => ({op: 'upsert', id, record, ...(discoveryOnly ? {reviewDiscoveryOnly: true} : {})})));
  saveLocalRecords();
  saveOutbox();
  void flushOutbox();
  render();
  return updated.size;
}

function discardPendingJob(id) {
  const record = records.find(item => item.id === id);
  if (!record || record.status === 'Descartada' || !isPreparingStatus(record.status) || isApplication(record)) return false;
  const discarded = applicationFormRecord({
    ...record, status: 'Descartada', nextAction: '', updatedAt: new Date().toISOString()
  }, record, {today: localToday(), followupDate: ''});
  saveRecord(discarded);
  return true;
}

function deleteRecord(id) {
  const record = records.find(item => item.id === id);
  if (!record || !confirm(`Excluir ${record.company} — ${record.role}?`)) return;
  userStorage.rememberDeletion(id);
  records = records.filter(item => item.id !== id);
  saveLocalRecords();
  queueMutation({op: 'delete', id});
  jobDialog.close();
  render();
  showToast('Vaga excluída');
}

function showToast(message) {
  const toast = $('#toast');
  toast.textContent = message;
  toast.classList.add('show');
  clearTimeout(showToast.timer);
  showToast.timer = setTimeout(() => toast.classList.remove('show'), 2600);
}

function openResumeLibrary() {
  resumeLibrary?.open();
}

function activeProfile() {
  return userProfile;
}

function displayProfile(profile) {
  if (!profile) return null;
  if (profile.name) return profile;
  const detected = Number(profile.stats?.detectedSkillCount || 0);
  const resumeCount = Number(profile.stats?.resumeCount || (profile.sourceResume ? 1 : 0));
  const sourceCount = Number(profile.stats?.sourceCount || Math.max(1, resumeCount));
  const email = session?.user?.email || 'Perfil profissional';
  return {
    ...profile,
    name: session?.user?.user_metadata?.full_name || email.split('@')[0],
    headline: 'Perfil-base privado para análise de aderência',
    summary: `Base consolidada com ${detected} competências identificadas em ${sourceCount} ${sourceCount === 1 ? 'fonte privada' : 'fontes privadas'}. Versões em português, inglês e adaptadas complementam o perfil sem apagar evidências anteriores.`,
    updatedAt: profile.generatedAt ? formatDate(profile.generatedAt.slice(0, 10)) : 'agora',
    facts: [
      {label: 'Experiência', value: profile.seniority?.yearsLabel || 'Não informada'},
      {label: 'Competências', value: `${detected} identificadas`},
      {label: 'Currículos', value: `${resumeCount} ${resumeCount === 1 ? 'versão' : 'versões'}`},
      {label: 'Privacidade', value: 'Por conta'}
    ],
    experience: []
  };
}

function profileInitials(value) {
  const parts = String(value || '').trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return 'CV';
  return [parts[0], parts.length > 1 ? parts.at(-1) : '']
    .filter(Boolean)
    .map(part => Array.from(part)[0] || '')
    .join('')
    .toLocaleUpperCase('pt-BR') || 'CV';
}

function renderProfileAccess() {
  const allowed = Boolean(session && activeProfile());
  $('#profileUnavailableState').hidden = allowed;
  $$('[data-profile-content]').forEach(element => {
    if (element.id === 'analysisResult') {
      if (!allowed) element.hidden = true;
      return;
    }
    element.hidden = !allowed;
  });
  $('#profileSignInBtn').hidden = Boolean(session);
  $('#profileUnavailableMessage').textContent = session
    ? 'Envie um ou mais currículos para criar sua base privada. Versões PT, EN e adaptadas somam evidências ao mesmo perfil.'
    : 'Entre e envie seus currículos. O app criará uma base privada por conta para comparar suas experiências com cada vaga.';
  if (allowed) renderBaseProfile();
}

function renderBaseProfile() {
  const profile = displayProfile(activeProfile());
  if (!profile) return;
  const linkedin = profile.sources?.find(source => source.id === 'curated:linkedin-skills')?.profile;
  const entries = linkedin?.linkedInEntries || [];
  $('#linkedInEvidence').innerHTML = entries.length ? entries.map(entry =>
    `<p><strong>${escapeHtml(entry.label)}</strong> · ${escapeHtml(entry.references.join(' · ') || 'Declarada no perfil')}</p>`).join('') : '<p>Sem competências do LinkedIn importadas.</p>';
  const confirmations = profile.sources?.find(s => s.id === 'curated:confirmed-skills')?.profile.confirmations || [];
  $('#confirmedEvidence').innerHTML = confirmations.map(item => `<p><strong>${escapeHtml(item.name)}</strong> · ${escapeHtml(item.evidence)}</p>`).join('');
  $('#strictSearchPreset').checked = usesSeniorQaCriteria(profile);
  $('#profileAvatar').textContent = profileInitials(profile.name);
  $('#profileName').textContent = profile.name;
  $('#profileHeadline').textContent = profile.headline;
  $('#profileSummary').textContent = profile.summary;
  $('#profileUpdatedAt').textContent = `Base atualizada em ${profile.updatedAt}`;
  $('#profileFacts').innerHTML = (profile.facts || []).map(item => `<div class="profile-fact"><span>${escapeHtml(item.label)}</span><strong>${escapeHtml(item.value)}</strong></div>`).join('');
  $('#profileSkillGroups').innerHTML = visibleSkillsByGroup(profile.skillCatalog).map(group => `<section class="profile-skill-group"><h3>${escapeHtml(group.name)}</h3><div class="profile-skill-list">${group.skills.map(skill => `<span class="profile-skill" title="${escapeHtml(skill.evidence)}">${escapeHtml(skill.label)}${skill.years ? ` · ${escapeHtml(skill.years)}` : ''}</span>`).join('')}</div></section>`).join('');
  $('#profileExperience').innerHTML = (profile.experience || []).length
    ? profile.experience.map(item => `<article class="profile-role"><div class="profile-role-head"><strong>${escapeHtml(item.company)}</strong><time>${escapeHtml(item.period)}</time></div><h4>${escapeHtml(item.role)}</h4><p>${escapeHtml(item.summary)}</p></article>`).join('')
    : '<p class="empty-inline">As experiências são representadas pelas evidências consolidadas de todas as versões enviadas.</p>';
}

async function prepareProfileFromResumeFile({file, title, languageCode, targetRole}) {
  const text = await extractPdfText(file);
  return {
    ...buildUserProfileFromResumeText(text, {referenceYear: new Date().getFullYear()}),
    generatedAt: new Date().toISOString(),
    sourceResume: {
      title,
      languageCode,
      targetRole: targetRole || ''
    }
  };
}

function queueProfileWrite(action) {
  const next = profileWriteQueue.catch(() => undefined).then(action);
  profileWriteQueue = next.catch(() => undefined);
  return next;
}

function authoritativeResumesFor(userId) {
  return authoritativeResumeState?.userId === userId
    ? authoritativeResumeState.resumes
    : null;
}

async function persistMasterProfile(nextProfile, userId, {syncCloud = true} = {}) {
  if (session?.user?.id !== userId) return false;
  if (!userStorage.saveProfile(nextProfile)) {
    const error = new Error('Não foi possível salvar o perfil criado neste aparelho.');
    error.code = 'profile_storage_failed';
    throw error;
  }
  userProfile = nextProfile;
  profileRevision += 1;
  renderProfileAccess();
  if (syncCloud && profileService) {
    const synced = await syncProfileNow({userId, profile: nextProfile});
    if (!synced) showToast('Perfil salvo neste aparelho, mas ainda não sincronizado.');
  }
  return true;
}

async function syncProfileNow({userId = session?.user?.id, profile = userProfile} = {}) {
  if (profileCloudStatus === 'loading') {
    profileSyncPending = true;
    return false;
  }
  if (!profileService || !resumeService || !userId || session?.user?.id !== userId || !navigator.onLine) {
    profileSyncPending = true;
    return false;
  }
  const scopeVersion = dataScopeVersion;
  try {
    // Always re-read the private table before saving. The in-memory library is
    // only a UI cache and can be stale when another device deletes/replaces a
    // PDF or while a batch upload is still notifying its final state.
    const currentResumes = (await resumeService.list(userId)).filter(item => item.is_ready !== false);
    if (!isCurrentDataScope(userId, scopeVersion)) return false;
    authoritativeResumeState = {userId, resumes: currentResumes};
    const remote = await profileService.load(userId);
    if (!isCurrentDataScope(userId, scopeVersion)) return false;
    const merged = mergeMasterProfilesForResumes(remote, profile, currentResumes);
    if (!merged) {
      await profileService.clear(userId);
      if (!isCurrentDataScope(userId, scopeVersion)) return false;
      userStorage.saveProfile(null);
      userProfile = null;
      profileRevision += 1;
      profileSyncPending = false;
      renderProfileAccess();
      return true;
    }
    const saved = await profileService.save({userId, profile: merged});
    if (!isCurrentDataScope(userId, scopeVersion)) return false;
    userStorage.saveProfile(saved);
    userProfile = saved;
    profileRevision += 1;
    profileSyncPending = false;
    renderProfileAccess();
    return true;
  } catch (error) {
    profileSyncPending = true;
    console.warn('Não foi possível sincronizar o perfil-base.', error);
    return false;
  }
}

async function storePreparedProfile({profile, resume, userId}) {
  return queueProfileWrite(async () => {
    const currentResumes = (resumeLibrary?.getResumes?.() || []).filter(item => item.is_ready !== false);
    const currentResume = currentResumes.find(item => item.id === resume?.id);
    if (!profile
      || session?.user?.id !== userId
      || !currentResume
      || Number(currentResume.version || 1) !== Number(resume.version || 1)) return false;
    // Batch upload prepares the profile before its final state notification.
    // The library's in-memory list already contains the committed row and is
    // therefore safe to use as the current authority for this write.
    authoritativeResumeState = {userId, resumes: currentResumes};
    const nextProfile = upsertResumeProfile(userProfile, {profile, resume: currentResume});
    return persistMasterProfile(nextProfile, userId);
  });
}

async function ensureProfileForResume(resume) {
  const userId = session?.user?.id;
  const scopeVersion = dataScopeVersion;
  if (!userId || !resumeService || !resume || masterProfileHasResume(userProfile, resume)) return;
  const resumeVersion = Number(resume.version || 1);
  const hydrationKey = `${userId}:${resume.id}:${resumeVersion}`;
  if (profileHydrations.has(hydrationKey)) return profileHydrations.get(hydrationKey);

  const promise = (async () => {
    try {
      const file = await resumeService.download(resume);
      if (!isCurrentDataScope(userId, scopeVersion)) return;
      const profile = await prepareProfileFromResumeFile({
        file,
        title: resume.title,
        languageCode: resume.language_code,
        targetRole: resume.target_role || ''
      });
      if (!isCurrentDataScope(userId, scopeVersion)) return;
      const stored = await storePreparedProfile({profile, resume, userId});
      if (!isCurrentDataScope(userId, scopeVersion)) return;
      if (stored) {
        resumeLibrary?.setOnboardingRequired(false);
        showToast('Perfil-base atualizado com este currículo.');
      }
    } catch (error) {
      if (isCurrentDataScope(userId, scopeVersion)) resumeLibrary?.showError(error);
    }
  })();
  profileHydrations.set(hydrationKey, promise);
  try {
    await promise;
  } finally {
    if (profileHydrations.get(hydrationKey) === promise) profileHydrations.delete(hydrationKey);
  }
}

async function ensureProfilesForResumes(resumes) {
  for (const resume of resumes) {
    if (!masterProfileHasResume(userProfile, resume)) await ensureProfileForResume(resume);
  }
}

function handleResumeLibraryState({loaded, resumes, userId}) {
  if (!session || userId !== session.user.id) {
    resumeLibrary?.setOnboardingRequired(false);
    return;
  }
  if (accountView === 'update-password') return;
  if (!loaded) {
    // The library starts with an empty in-memory array. That is a loading
    // state, not proof that this account has no resumes.
    resumeLibrary?.setOnboardingRequired(false);
    return;
  }
  authoritativeResumeState = {userId, resumes: [...resumes]};
  // A confirmed existing document is enough to complete onboarding, even if
  // the optional profile snapshot is still loading from another device.
  if (resumes.length) resumeLibrary?.setOnboardingRequired(false);
  if (profileCloudStatus === 'loading') {
    pendingResumeLibraryState = {loaded, resumes, userId};
    return;
  }
  pendingResumeLibraryState = null;
  if (!resumes.length) {
    const reconciled = reconcileMasterProfileResumes(userProfile, []);
    if (reconciled !== userProfile) void queueProfileWrite(() => persistMasterProfile(reconciled, userId));
    else if (profileSyncPending) void queueProfileWrite(() => syncProfileNow({userId, profile: reconciled}));
    if (accountDialog.open) accountDialog.close();
    resumeLibrary?.setOnboardingRequired(true);
    return;
  }
  const reconciled = reconcileMasterProfileResumes(userProfile, resumes);
  if (reconciled !== userProfile) void queueProfileWrite(() => persistMasterProfile(reconciled, userId));
  else if (profileSyncPending) void queueProfileWrite(() => syncProfileNow({userId, profile: reconciled}));
  const missing = resumes.filter(resume => !masterProfileHasResume(reconciled, resume));
  // Existing PDFs complete onboarding. Profile extraction/hydration can
  // continue in the background and must never reopen the mandatory dialog.
  resumeLibrary?.setOnboardingRequired(false);
  if (reconciled) renderProfileAccess();
  if (missing.length) void ensureProfilesForResumes(missing);
}

function openProfileAnalyzer() {
  renderProfileAccess();
  $('#useAnalysisBtn').hidden = false;
  refreshAnalysisDuplicate();
  if (!profileDialog.open) {
    profileDialog.showModal();
    profileDialog.querySelector('.dialog-body').scrollTop = 0;
  }
}

function saveAnalysisDraft() {
  const link = $('#analysisJobLink').value;
  if (link !== postingContext.link) postingContext = {};
  analysisDraft = {
    ...postingContext,
    title: $('#analysisJobTitle').value,
    description: $('#analysisJobDescription').value,
    link: $('#analysisJobLink').value,
    company: $('#coverLetterCompany').value,
  };
  userStorage.saveAnalysisDraft(analysisDraft);
}

function fillAnalysisDraft({title = '', description = '', link = '', company = '', workplace, location, salary, contract} = {}) {
  postingContext = {link, workplace, location, salary, contract};
  $('#analysisJobTitle').value = title;
  $('#analysisJobDescription').value = description;
  $('#analysisJobLink').value = link;
  $('#coverLetterCompany').value = company;
  if (profileDialog.open) refreshAnalysisDuplicate();
}

function trackedPostingForLink(link, exceptId) {
  if (!postingKey(link)) return;
  return existingPosting({link}, exceptId ? records.filter(record => record.id !== exceptId) : records);
}

function trackedPostingMessage(record) {
  const vacancy = [record.role || 'Vaga sem título', record.company].filter(Boolean).join(' — ');
  return `Vaga já cadastrada: ${vacancy}. Situação atual: ${record.status || 'Não informada'}.`;
}

function refreshAnalysisDuplicate() {
  const duplicate = trackedPostingForLink($('#analysisJobLink').value);
  const message = duplicate ? trackedPostingMessage(duplicate) : '';
  const notice = $('#analysisDuplicateStatus');
  if (notice.textContent !== message) notice.textContent = message;
  const state = lastAnalysis && usesSeniorQaCriteria(activeProfile()) ? evaluateSeniorQa(analysisDraft, workMode(analysisDraft)).state : '';
  $('#useAnalysisBtn').disabled = Boolean(duplicate || state === 'excluded');
  $('#useAnalysisBtn').textContent = state === 'review' ? 'Guardar em A confirmar' : 'Salvar vaga para aplicar';
  return duplicate;
}

function showImportStatus(message = '', {error = false, busy = false} = {}) {
  const status = $('#analysisImportStatus');
  status.dataset.error = String(error);
  status.textContent = message;
  for (const id of ['importJobLinkBtn', 'importJobScreenshotsBtn', 'analyzeFitBtn']) {
    $(`#${id}`).disabled = busy;
  }
  $('#undoJobImportBtn').hidden = busy || !draftBeforeImport;
}

function clearAnalysisImport() {
  analysisImport?.abort();
  analysisImport = null;
  draftBeforeImport = null;
  showImportStatus();
}

function invalidateAnalysis() {
  lastAnalysis = null;
  $('#resumeDraft').value = '';
  $('#resumeDraftPanel').hidden = true;
  $('#analysisResult').hidden = true;
}

async function fillAnalysisFromImport(files) {
  if (analysisImport || !profileDialog.open || !session || !activeProfile()) return;
  saveAnalysisDraft();
  const previousDraft = analysisDraft;
  if (!files && refreshAnalysisDuplicate()) return;
  if (!files && isSylisionPosting(previousDraft)) {
    showImportStatus(SYLISION_EXCLUSION, {error: true});
    return;
  }
  const controller = new AbortController();
  analysisImport = controller;
  const {signal} = controller;
  showImportStatus(files ? 'Preparando a leitura dos prints…' : 'Lendo a página da vaga…', {busy: true});
  try {
    const imported = files
      ? await importJobFromScreenshots(files, {
        signal,
        onProgress: (current, total) => showImportStatus(`Lendo print ${current} de ${total}…`, {busy: true}),
      })
      : await readPosting(normalizeJobLink(previousDraft.link), {signal});
    if (signal.aborted) return;
    if (!profileDialog.open || !activeProfile()) {
      clearAnalysisImport();
      return;
    }
    const sameLink = [previousDraft.link, imported.link, ...(imported.alternateLinks || [])]
      .find(link => trackedPostingForLink(link));
    if (sameLink) {
      $('#analysisJobLink').value = sameLink;
      saveAnalysisDraft();
      invalidateAnalysis();
      refreshAnalysisDuplicate();
      showImportStatus();
      return;
    }
    if (isSylisionPosting(imported)) {
      showImportStatus(SYLISION_EXCLUSION, {error: true});
      return;
    }
    draftBeforeImport = previousDraft;
    fillAnalysisDraft({...imported, link: imported.link || previousDraft.link, title: imported.title || (files ? previousDraft.title : '')});
    saveAnalysisDraft();
    invalidateAnalysis();
    showImportStatus('Vaga preenchida. Revise os campos e toque em “Analisar aderência”.');
  } catch (error) {
    if (!signal.aborted) showImportStatus(error.message, {error: true});
  } finally {
    if (analysisImport === controller) analysisImport = null;
  }
}

function undoAnalysisImport() {
  if (!draftBeforeImport) return;
  fillAnalysisDraft(draftBeforeImport);
  saveAnalysisDraft();
  invalidateAnalysis();
  draftBeforeImport = null;
  showImportStatus('Importação desfeita.');
}

function analysisItems(items, emptyMessage) {
  if (!items.length) return `<p class="empty-inline">${escapeHtml(emptyMessage)}</p>`;
  return items.map(item => `<article class="analysis-item"><strong>${escapeHtml(item.label)}<span>${escapeHtml(item.years || item.levelLabel)}</span></strong><p>${escapeHtml(item.evidence)}</p></article>`).join('');
}

function analysisBreakdown(items) {
  const labels = {
    required: 'Obrigatórios',
    general: 'Contexto da vaga',
    responsibilities: 'Responsabilidades',
    preferred: 'Desejáveis',
    skills: 'Habilidades',
  };
  if (!items?.length) return '<p class="empty-inline">Nenhum requisito reconhecido para detalhar.</p>';
  return items.map(item => {
    const score = item.score ?? 0;
    const detail = `${item.matchedCount} atendido${item.matchedCount === 1 ? '' : 's'} de ${item.criterionCount}`;
    return `<div class="analysis-breakdown-item"><div><strong>${escapeHtml(labels[item.section] || item.section)}</strong><span>${score}%</span></div><div class="analysis-breakdown-track"><i style="--breakdown-score:${score}%"></i></div><small>${detail}${item.partialCount ? ` · ${item.partialCount} com atendimento parcial` : ''}${item.gapCount ? ` · ${item.gapCount} lacuna${item.gapCount === 1 ? '' : 's'}` : ''}</small></div>`;
  }).join('');
}

function coverLetterFilename(title, language) {
  const slug = String(title || 'job')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 70) || 'job';
  return `cover-letter-${slug}-${language === 'en' ? 'en' : 'pt-br'}.txt`;
}

function generateCoverLetter() {
  if (!lastAnalysis || !activeProfile()) return;
  const language = $('#coverLetterLanguage').value;
  const result = buildCoverLetter({
    profile: activeProfile(),
    analysis: lastAnalysis,
    jobTitle: lastAnalysis.title,
    jobDescription: lastAnalysis.description,
    company: $('#coverLetterCompany').value,
    candidateName: $('#coverLetterName').value,
    language,
  });
  $('#coverLetterText').value = result.body;
  $('#coverLetterEditor').hidden = false;
  $('#coverLetterStatus').textContent = `${result.subject} · revise antes de enviar.`;
  $('#coverLetterText').focus();
}

async function copyTextToClipboard(text) {
  try {
    if (navigator.clipboard?.writeText) await navigator.clipboard.writeText(text);
    else throw new Error('clipboard_unavailable');
  } catch {
    const helper = document.createElement('textarea');
    helper.value = text;
    helper.setAttribute('readonly', '');
    helper.style.position = 'fixed';
    helper.style.opacity = '0';
    document.body.append(helper);
    helper.select();
    document.execCommand('copy');
    helper.remove();
  }
}

async function copyCoverLetter() {
  const text = $('#coverLetterText').value.trim();
  if (!text) return;
  await copyTextToClipboard(text);
  $('#coverLetterStatus').textContent = 'Cover letter copiada para a área de transferência.';
}

function downloadCoverLetter() {
  const text = $('#coverLetterText').value.trim();
  if (!text) return;
  download(coverLetterFilename(lastAnalysis?.title, $('#coverLetterLanguage').value), `${text}\n`, 'text/plain;charset=utf-8');
  $('#coverLetterStatus').textContent = 'Cover letter baixada em formato .txt.';
}

function exportCoverLetterPdf() { printDraft($('#coverLetterText').value, 'Carta', $('#coverLetterLanguage').value); }

function printDraft(value, kind, language) {
  const text = value.trim();
  if (!text) return;
  const popup = window.open('', '_blank');
  if (!popup) {
    showToast('Permita abrir a janela de impressão para exportar o PDF.');
    return;
  }
  const title = kind + ' - ' + (lastAnalysis?.title || 'Candidatura');
  const formattedText = escapeHtml(text).replace(/\n/g, '<br>');
  popup.document.write(`<!doctype html><html lang="${language === 'en' ? 'en' : 'pt-BR'}"><head><meta charset="utf-8"><title>${escapeHtml(title)}</title><style>
    @page { size: A4; margin: 24mm 22mm; }
    * { box-sizing: border-box; }
    body { margin: 0; color: #17202a; background: #fff; font-family: Arial, Helvetica, sans-serif; font-size: 12pt; line-height: 1.55; }
    main { max-width: 170mm; margin: 0 auto; white-space: normal; overflow-wrap: anywhere; }
    @media print { body { print-color-adjust: exact; -webkit-print-color-adjust: exact; } }
  </style></head><body><main>${formattedText}</main></body></html>`);
  popup.document.close();
  const print = () => {
    popup.focus();
    popup.print();
  };
  if (popup.document.readyState === 'complete') window.setTimeout(print, 150);
  else popup.addEventListener('load', print, {once: true});
  showToast('Escolha “Salvar como PDF” na janela de impressão.');
}

function readJobAnalysis() {
  const profile = activeProfile();
  if (!session || !profile) {
    renderProfileAccess();
    return;
  }
  const title = $('#analysisJobTitle').value.trim();
  const description = $('#analysisJobDescription').value.trim();
  const result = analyzeJobDescription(description, {profile, title});
  saveAnalysisDraft();
  let link = '';
  try { link = normalizeJobLink(analysisDraft.link); } catch { /* The link is optional for manual analysis. */ }
  lastAnalysis = {...result, title, description, link, company: analysisDraft.company.trim()};
  return lastAnalysis;
}

async function prepareResumeDraft() {
  const analysis = lastAnalysis;
  const owner = session?.user.id;
  if (!owner || !analysis) return;
  const choice = suggestResume(analysis.description);
  if (!choice) return;
  try {
    const pdf = await resumeService.download(choice.resume);
    const content = await extractPdfText(pdf);
    if (session?.user.id !== owner || lastAnalysis !== analysis) return;
    const draft = resumeDraft(content, choice);
    $('#resumeDraft').value = draft.text;
    $('#resumeChanges').textContent = [draft.terms.length ? 'Destaques acrescentados: ' + draft.terms.join(', ') : 'Texto extraído do PDF selecionado.', draft.moved.length ? 'Experiências reposicionadas: ' + draft.moved.join(' · ') : 'Ordem das experiências preservada.'].join(' ');
    $('#resumeDraftPanel').hidden = false;
  } catch { if (session?.user.id === owner && lastAnalysis === analysis) showToast('Não foi possível ler o PDF selecionado.'); }
}

function runFitAnalysis(event) {
  event?.preventDefault();
  const result = readJobAnalysis();
  if (!result) return;

  $('#analysisResult').hidden = false;
  const scoreIndicator = $('#analysisScore');
  scoreIndicator.hidden = result.overallScore === null;
  scoreIndicator.style.setProperty('--score', `${result.overallScore ?? 0}%`);
  scoreIndicator.dataset.score = result.overallScore === null ? '' : `${result.overallScore}%`;
  scoreIndicator.setAttribute('aria-label', `Aderência geral de ${scoreIndicator.dataset.score}`);
  const saved = trackedPostingForLink(result.link);
  const decision = saved?.reviewHistory ? reviewedEligibility(saved) :
    usesSeniorQaCriteria(activeProfile()) ? discoveryEligibility(analysisDraft, createPostingMatcher(records)) : null;
  $('#analysisCriteria').textContent = decision ? (decision.state === 'eligible' ? 'Para aplicar' : decision.state === 'review' ? 'A confirmar' : 'Fora dos critérios') + ' · ' +
    decision.criteria.map(c => c.label + ': ' + c.evidence).join(' · ') : '';
  $('#analysisTitle').textContent = result.recommendation.title;
  $('#analysisCoverage').textContent = result.totalRequirementCount
    ? `${result.evaluatedRequirementCount} de ${result.totalRequirementCount} itens comparados (${result.recognizedCoverage}% de cobertura)`
    : '';
  const requiredPending = result.unmappedRequiredCount
    ? `, incluindo ${result.unmappedRequiredCount} ${result.unmappedRequiredCount === 1 ? 'obrigatório' : 'obrigatórios'}` : '';
  const unmapped = result.unmappedRequirementCount
    ? ` ${result.unmappedRequirementCount} ${result.unmappedRequirementCount === 1 ? 'item ficou' : 'itens ficaram'} sem comparação automática${requiredPending}.` : '';
  refreshAnalysisDuplicate();
  $('#analysisSummary').textContent = `${result.recommendation.text}${unmapped}`;
  $('#analysisUnmapped').hidden = !result.unmappedItems.length;
  $('#analysisUnmapped').open = false;
  $('#analysisUnmapped ul').replaceChildren(...result.unmappedItems.map(text => {
    const li = document.createElement('li');
    li.textContent = text;
    return li;
  }));
  const scoreCard = $('#analysisScoreCard');
  scoreCard.classList.toggle('has-overall-score', result.overallScore !== null);
  scoreCard.classList.remove('success', 'accent', 'warning', 'danger', 'neutral');
  scoreCard.classList.add(result.recommendation.tone);
  $('#analysisBreakdown').innerHTML = analysisBreakdown(result.scoreBreakdown);
  $('#analysisMatches').innerHTML = analysisItems(result.matches, 'Nenhuma evidência forte foi detectada.');
  $('#analysisPartials').innerHTML = analysisItems(result.partials, 'Nenhuma experiência parcial ou recente detectada.');
  $('#analysisGaps').innerHTML = analysisItems(result.gaps, 'Nenhuma lacuna explícita foi detectada no texto.');
  if (!$('#coverLetterName').value) $('#coverLetterName').value = activeProfile().name || session?.user?.user_metadata?.full_name || '';
  const choice = suggestResume(result.description);
  $('#resumeChoice').textContent = choice ? choice.label + ' · ' + choice.reason : 'Nenhum PDF disponível.';
  $('#prepareResumeDraft').disabled = !choice;
  $('#resumeDraftPanel').hidden = true;
  $('#resumeDraft').value = '';
  $('#coverLetterPanel').hidden = false;
  $('#coverLetterEditor').hidden = true;
  $('#coverLetterText').value = '';
  $('#coverLetterStatus').textContent = '';
  $('#analysisResult').scrollIntoView({behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start'});
}

function prepareDiscoveredJob(job) {
  if (!activeProfile() || !session) return;
  openProfileAnalyzer();
  clearAnalysisImport();
  saveAnalysisDraft();
  draftBeforeImport = analysisDraft;
  fillAnalysisDraft(job);
  $('#useAnalysisBtn').hidden = true;
  $('#coverLetterLanguage').value = postingLanguage(job.description);
  runFitAnalysis();
  generateCoverLetter();
  showImportStatus();
}

async function useAnalysisInNewJob() {
  if (refreshAnalysisDuplicate()) {
    $('#analysisDuplicateStatus').focus();
    return;
  }
  if (!readJobAnalysis()) return;
  if (usesSeniorQaCriteria(activeProfile())) {
    const state = evaluateSeniorQa(analysisDraft, workMode(analysisDraft)).state;
    if (state === 'excluded') return;
    if (state === 'review') {
      if (!lastAnalysis.link || !lastAnalysis.title || !lastAnalysis.company) {
        showToast('Informe o link, o cargo e a empresa para guardar a pendência.');
        return;
      }
      const analysis = lastAnalysis;
      const added = await enqueueReviewJobs([{...analysisDraft, analysis}], () => lastAnalysis === analysis && profileDialog.open);
      if (added) { profileDialog.close(); location.hash = '#a-confirmar'; }
      return;
    }
  }
  profileDialog.close();
  openJobForm({
    ...savedJobFormDefaults(),
    role: lastAnalysis.title,
    company: lastAnalysis.company,
    jobLink: lastAnalysis.link,
    ...(lastAnalysis.link ? {source: isLinkedInJobLink(lastAnalysis.link) ? 'LinkedIn' : 'Site da empresa'} : {}),
    fit: String(lastAnalysis.overallScore ?? ''),
    contactEmail: emailFromJobDescription(lastAnalysis.description),
    jobDescription: lastAnalysis.description
  });
  const strengths = lastAnalysis.matches.map(item => item.label).slice(0, 6).join(', ') || 'não identificados';
  const gaps = lastAnalysis.gaps.map(item => item.label).slice(0, 6).join(', ') || 'nenhuma lacuna explícita';
  const assessment = lastAnalysis.overallScore !== null
    ? `Análise local de aderência: ${lastAnalysis.overallScore}%`
    : `Sem nota geral (${lastAnalysis.evaluatedRequirementCount} de ${lastAnalysis.totalRequirementCount} itens comparados)`;
  $('#notes').value = `${assessment}. Pontos fortes: ${strengths}. Lacunas: ${gaps}.`;
  showToast('Vaga preparada para aplicar');
}

function download(name, content, type) {
  const url = URL.createObjectURL(new Blob([content], {type}));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 500);
}

function exportBackup() {
  download(`backup-vagas-${localToday()}.json`, JSON.stringify({version: 2, exportedAt: new Date().toISOString(), records}, null, 2), 'application/json;charset=utf-8');
}

function exportCsv() {
  const columns = [['company','Empresa'],['role','Vaga'],['jobLink','Link'],['source','Origem'],['sourceDetail','Detalhe da origem'],['contact','Contato'],['contactEmail','E-mail'],['dateFound','Data encontrada'],['dateApplied','Data candidatura'],['status','Status'],['response','Resposta'],['responseDate','Data resposta'],['lastInteraction','Última interação'],['followupDate','Próximo follow-up'],['priority','Prioridade'],['fit','Aderência (%)'],['arrangement','Modalidade/Fuso'],['contract','Contrato'],['salary','Salário'],['currency','Moeda'],['resumeUsed','Currículo'],['nextAction','Próxima ação'],['notes','Observações'],['contactInitiative','Convite de recrutador']];
  const cell = value => `"${String(value ?? '').replaceAll('"', '""')}"`;
  const lines = [columns.map(([, label]) => cell(label)).join(';')];
  for (const record of records) {
    const row = {...record, resumeUsed: resumeVersionLabel(record.resumeUsed)};
    row.contactInitiative = record.contactInitiative === 'candidate' ? 'Não' : '';
    if (hasRecruiterInvitation(record)) row.contactInitiative = 'Sim';
    lines.push(columns.map(([key]) => cell(row[key])).join(';'));
  }
  download(`candidaturas-${localToday()}.csv`, `\ufeff${lines.join('\r\n')}`, 'text/csv;charset=utf-8');
}

async function importBackup(file) {
  const scopeVersion = dataScopeVersion;
  const replaceLocal = $('#replaceLocalBackup').checked;
  $('#replaceLocalBackup').checked = false;
  let incoming;
  try {
    incoming = parseJobBackup(await file.text());
  } catch {
    alert('Este arquivo não é um backup válido do rastreador.');
    return;
  } finally {
    $('#importFile').value = '';
  }

  if (scopeVersion !== dataScopeVersion) return;
  const message = replaceLocal
    ? `Substituir as ${records.length} vagas deste aparelho pelos registros do backup? As vagas já sincronizadas continuam na nuvem.`
    : 'Adicionar o backup ao rastreador? Registros com o mesmo ID serão atualizados.';
  if (!confirm(message)) return;
  const restored = restoreJobBackup(records, outbox, incoming, {replaceLocal});
  records = restored.records;
  outbox = restored.outbox;
  saveLocalRecords();
  saveOutbox();
  for (const id of restored.importedIds) userStorage.forgetDeletion(id);
  render();
  await flushOutbox();
  if (scopeVersion === dataScopeVersion) showToast(`${restored.importedIds.size} vagas importadas`);
}

function setSyncState(state, label) {
  const pill = $('#syncPill');
  pill.classList.remove('online', 'syncing', 'error');
  if (state) pill.classList.add(state);
  $('#syncPillText').textContent = label;
  const detail = !navigator.onLine ? 'Offline · alterações protegidas neste aparelho' : session ? (state === 'error' ? 'Alterações pendentes de sincronização' : state === 'syncing' ? 'Sincronizando alterações…' : 'Sincronizado com a nuvem') : 'Dados disponíveis neste aparelho';
  $('#syncLabel').textContent = detail;
}

function reconcileSavedClosures() {
  const repairs = [];
  records = records.map(record => {
    const repaired = reconcilePostingClosure(record);
    if (repaired !== record) repairs.push(repaired);
    return repaired;
  });
  if (!repairs.length) return;
  for (const record of repairs) {
    const pending = outbox.find(item => item.id === record.id);
    if (pending?.op === 'delete') continue;
    outbox = outbox.filter(item => item !== pending);
    outbox.push({...pending, op: 'upsert', id: record.id, record, postingCheckOnly: !pending || pending.postingCheckOnly === true});
  }
  saveLocalRecords();
  saveOutbox();
}

function switchDataContext(nextSession) {
  const nextAccount = nextSession?.user
    ? {id: nextSession.user.id, email: nextSession.user.email || ''}
    : null;
  const nextUserId = nextAccount?.id || null;
  if (userStorage.activeUserId === nextUserId) return false;
  $('#companyFilters').reset();
  const snapshot = userStorage.switchUser(nextAccount);
  records = snapshot.records;
  outbox = snapshot.outbox;
  reconcileSavedClosures();
  analysisDraft = snapshot.analysisDraft;
  userProfile = snapshot.profile;
  profileHydrations = new Map();
  profileRevision += 1;
  profileCloudStatus = nextUserId ? 'loading' : 'idle';
  pendingResumeLibraryState = null;
  profileSyncPending = false;
  authoritativeResumeState = null;
  postingRun?.abort();
  postingRun = null;
  $('#checkAllPostings').disabled = false;
  $('#batchCheckStatus').textContent = '';
  recommendationRequest?.abort();
  recommendationRequest = null;
  recommendedJobs = null;
  recommendationNotice = '';
  $('#reviewDialog').close();
  $('#reviewForm').reset();
  Object.values(jobDiscovery).forEach(page => page.reset());
  renderCompanies();
  jobDiscovery[activeView]?.activate();
  invalidateAnalysis();
  clearAnalysisImport();
  emailJobId = '';
  emailDialog.close();
  emailForm.reset();
  fillAnalysisDraft(analysisDraft);
  if (jobDialog.open) {
    jobDialog.close();
    jobForm.reset();
  }
  dataScopeVersion += 1;
  syncInFlight = false;
  updateResumeOptions([]);
  renderProfileAccess();
  render();
  return true;
}

function applySession(nextSession, {refreshResumes = true} = {}) {
  session = nextSession || null;
  const contextChanged = switchDataContext(session);
  resumeLibrary?.handleAuthChange({refresh: refreshResumes});
  renderProfileAccess();
  if (session && (contextChanged || profileCloudStatus === 'idle')) {
    profileCloudStatus = 'loading';
    void loadCloudProfile(session.user.id, dataScopeVersion);
  }
}

function isCurrentDataScope(userId, scopeVersion) {
  return dataScopeVersion === scopeVersion
    && userStorage.activeUserId === userId
    && session?.user?.id === userId;
}

async function loadCloudProfile(userId, scopeVersion) {
  if (!profileService || !isCurrentDataScope(userId, scopeVersion)) return;
  const revisionAtStart = profileRevision;
  try {
    const cloudProfile = await profileService.load(userId);
    if (!isCurrentDataScope(userId, scopeVersion) || revisionAtStart !== profileRevision) return;
    if (cloudProfile || userProfile) {
      const currentResumes = authoritativeResumesFor(userId);
      const merged = currentResumes
        ? mergeMasterProfilesForResumes(cloudProfile, userProfile, currentResumes)
        : mergeMasterProfiles(cloudProfile, userProfile) || cloudProfile || userProfile;
      userStorage.saveProfile(merged);
      userProfile = merged;
      profileRevision += 1;
      renderProfileAccess();
      // Upload only after the private resume list has been loaded. The retry
      // path below will reconcile again before saving, so deleted sources can
      // never be resurrected by a stale cache or another device.
      profileSyncPending = JSON.stringify(cloudProfile) !== JSON.stringify(merged);
    }
  } catch (error) {
    // The PDFs remain the source of truth and can rebuild the profile even if
    // the optional cloud snapshot is temporarily unavailable.
    console.warn('Não foi possível carregar o perfil-base da nuvem.', error);
  } finally {
    if (isCurrentDataScope(userId, scopeVersion)) {
      profileCloudStatus = 'loaded';
      const resumeState = pendingResumeLibraryState;
      pendingResumeLibraryState = null;
      if (resumeState) handleResumeLibraryState(resumeState);
      else if (profileSyncPending) void queueProfileWrite(() => syncProfileNow({userId}));
    }
  }
}

async function initCloud() {
  cloudState = cloudEnabled ? 'loading' : 'disabled';
  cloudErrorMessage = '';
  renderAccountState();
  if (!cloudEnabled) {
    applySession(null);
    return;
  }
  const callbackError = parseAuthCallbackError(location.href);
  if (callbackError) history.replaceState({}, document.title, removeAuthCallbackError(location.href));
  try {
    const {createClient} = await import('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm');
    supabase = createClient(cloudConfig.supabaseUrl, cloudConfig.supabaseAnonKey, {auth: {persistSession: true, autoRefreshToken: true, detectSessionInUrl: true}});
    supabase.auth.onAuthStateChange((event, nextSession) => {
      applySession(nextSession, {refreshResumes: false});
      const eventUserId = nextSession?.user?.id || null;
      if (event === 'PASSWORD_RECOVERY') {
        accountView = 'update-password';
        window.setTimeout(() => {
          renderAccountState();
          if (!accountDialog.open) accountDialog.showModal();
          $('#newPassword').focus();
        }, 0);
      } else if (event === 'SIGNED_OUT') {
        accountView = 'auth';
        authMode = 'signin';
        updateAuthModeUi();
      }
      renderAccountState();
      window.setTimeout(() => {
        if ((session?.user?.id || null) !== eventUserId) return;
        if (event !== 'PASSWORD_RECOVERY') resumeLibrary?.handleAuthChange();
        if (session) void syncFromCloud();
        else setSyncState('', 'Local');
      }, 0);
    });
    const {data, error} = await supabase.auth.getSession();
    if (error && !isExpiredAuthSession(error)) throw error;
    if (error) {
      applySession(null);
      cloudState = 'ready';
      accountView = callbackError ? 'reset-request' : 'auth';
      renderAccountState();
      const message = authErrorInfo(callbackError || error).message;
      if (callbackError) showPasswordResetError(message, true);
      else {
        $('#authError').textContent = message;
        $('#authError').hidden = false;
      }
      return;
    }
    applySession(data.session);
    cloudState = 'ready';
    renderAccountState();
    if (callbackError) {
      if (session) showToast(authErrorInfo(callbackError).message);
      else showPasswordResetError(authErrorInfo(callbackError).message, true);
    }
    if (session && accountView === 'update-password') {
      if (!accountDialog.open) accountDialog.showModal();
      window.setTimeout(() => $('#newPassword').focus(), 0);
    }
    if (session) await syncFromCloud();
  } catch (error) {
    cloudErrorMessage = authErrorInfo(error).message;
    cloudState = 'error';
    renderAccountState();
    setSyncState('error', 'Nuvem indisponível');
  }
}

function renderAccountState() {
  $('#setupState').hidden = cloudEnabled;
  const cloudReady = cloudState === 'ready';
  if (cloudReady && accountView === 'update-password' && !session) {
    accountView = 'reset-request';
    if ($('#passwordResetError').hidden) {
      $('#passwordResetError').textContent = 'Sua sessão de recuperação expirou. Solicite um novo link.';
      $('#passwordResetError').hidden = false;
    }
  }
  const showCloudStatus = cloudEnabled && !cloudReady;
  $('#authLoadingState').hidden = !showCloudStatus;
  $('#authLoadingTitle').textContent = cloudState === 'error' ? 'Não foi possível conectar' : 'Conectando à conta';
  $('#authLoadingDescription').textContent = cloudState === 'error'
    ? (cloudErrorMessage || 'Verifique sua internet e tente novamente.')
    : 'Aguarde um instante enquanto preparamos o acesso seguro.';
  $('#retryCloudBtn').hidden = cloudState !== 'error';
  $('.auth-loading-icon').hidden = cloudState === 'error';
  $('#authForm').hidden = !cloudReady || Boolean(session) || accountView !== 'auth';
  $('#signupSuccessState').hidden = !cloudReady || Boolean(session) || accountView !== 'signup-success';
  $('#passwordResetRequestForm').hidden = !cloudReady || Boolean(session) || accountView !== 'reset-request';
  $('#passwordUpdateForm').hidden = !cloudReady || !session || accountView !== 'update-password';
  $('#signedInState').hidden = !cloudReady || !session || accountView === 'update-password';
  if (session && accountView !== 'update-password') {
    $('#signedInEmail').textContent = session.user.email || 'Conta conectada';
    setSyncState('online', 'Sincronizado');
  }
}

function showPasswordResetError(message, openDialog = false) {
  accountView = 'reset-request';
  $('#passwordResetSuccess').hidden = true;
  $('#passwordResetError').textContent = message;
  $('#passwordResetError').hidden = false;
  renderAccountState();
  if (openDialog && !accountDialog.open) accountDialog.showModal();
  window.setTimeout(() => $('#passwordResetEmail').focus(), 0);
}

const authFieldElements = {
  email: ['#authEmail', '#authEmailError'],
  password: ['#authPassword', '#authPasswordError']
};

function clearAuthFieldError(field) {
  const [inputSelector, errorSelector] = authFieldElements[field];
  const input = $(inputSelector);
  const error = $(errorSelector);
  input.removeAttribute('aria-invalid');
  error.textContent = '';
  error.hidden = true;
}

function setAuthFieldError(field, message) {
  const [inputSelector, errorSelector] = authFieldElements[field];
  const input = $(inputSelector);
  const error = $(errorSelector);
  input.setAttribute('aria-invalid', 'true');
  error.textContent = message;
  error.hidden = false;
}

function clearAuthFeedback() {
  clearAuthFieldError('email');
  clearAuthFieldError('password');
  $('#authError').textContent = '';
  $('#authError').hidden = true;
}

function handleAuthFieldInput(field) {
  const hadGeneralError = !$('#authError').hidden;
  clearAuthFieldError(field);
  if (hadGeneralError) {
    $('#authEmail').removeAttribute('aria-invalid');
    $('#authPassword').removeAttribute('aria-invalid');
    $('#authError').textContent = '';
    $('#authError').hidden = true;
  }
}

function showAuthServiceError(error) {
  const {message, field} = authErrorInfo(error);
  if (field === 'email' || field === 'password') {
    setAuthFieldError(field, message);
    window.setTimeout(() => $(authFieldElements[field][0]).focus(), 0);
    return;
  }
  if (field === 'credentials') {
    $('#authEmail').setAttribute('aria-invalid', 'true');
    $('#authPassword').setAttribute('aria-invalid', 'true');
  }
  $('#authError').textContent = message;
  $('#authError').hidden = false;
  window.setTimeout(() => (field === 'credentials' ? $('#authPassword') : $('#authSubmit')).focus(), 0);
}

function updateAuthModeUi() {
  const isSignIn = authMode === 'signin';
  $('#authTitle').textContent = isSignIn ? 'Entrar' : 'Criar conta';
  $('#authDescription').textContent = isSignIn ? 'Use a mesma conta em todos os aparelhos.' : 'Sua conta mantém cada vaga privada.';
  $('#authSubmitLabel').textContent = isSignIn ? 'Entrar' : 'Criar conta';
  $('#toggleAuthMode').textContent = isSignIn ? 'Criar uma conta' : 'Já tenho uma conta';
  $('#forgotPasswordBtn').hidden = !isSignIn;
  $('#authPasswordHint').hidden = isSignIn;
  $('#authPassword').autocomplete = isSignIn ? 'current-password' : 'new-password';
}

function setAuthSubmitting(isSubmitting, submittedMode = authMode) {
  authSubmitting = isSubmitting;
  $('#authForm').setAttribute('aria-busy', String(isSubmitting));
  $('#authSubmit').disabled = isSubmitting;
  $('#authSubmit').setAttribute('aria-busy', String(isSubmitting));
  $('#authSubmitSpinner').hidden = !isSubmitting;
  $('#authSubmitLabel').textContent = isSubmitting
    ? (submittedMode === 'signin' ? 'Entrando…' : 'Criando conta…')
    : (authMode === 'signin' ? 'Entrar' : 'Criar conta');
  for (const id of ['authEmail', 'authPassword', 'toggleAuthMode', 'forgotPasswordBtn']) $(`#${id}`).disabled = isSubmitting;
}

async function submitAuth(event) {
  event.preventDefault();
  if (authSubmitting) return;
  clearAuthFeedback();
  const validation = validateAuthCredentials({email: $('#authEmail').value, password: $('#authPassword').value});
  if (!validation.isValid) {
    if (validation.errors.email) setAuthFieldError('email', validation.errors.email);
    if (validation.errors.password) setAuthFieldError('password', validation.errors.password);
    $(validation.errors.email ? '#authEmail' : '#authPassword').focus();
    return;
  }
  if (!supabase || cloudState !== 'ready') {
    showAuthServiceError(new Error('Falha de conexão com o serviço de conta.'));
    return;
  }

  const submittedMode = authMode;
  setAuthSubmitting(true, submittedMode);
  try {
    const result = submittedMode === 'signin'
      ? await supabase.auth.signInWithPassword(validation.credentials)
      : await supabase.auth.signUp(validation.credentials);
    if (result.error) throw result.error;

    if (submittedMode === 'signup' && !result.data.session) {
      $('#authPassword').value = '';
      $('#signupSuccessMessage').textContent = `Solicitação de cadastro recebida para ${validation.credentials.email}. Se o endereço puder ser cadastrado, você receberá um link de confirmação. Verifique também spam e lixo eletrônico.`;
      authMode = 'signin';
      accountView = 'signup-success';
      updateAuthModeUi();
      renderAccountState();
      window.setTimeout(() => $('#signupSuccessTitle').focus(), 0);
      return;
    }

    applySession(result.data.session || session);
    accountView = 'auth';
    authMode = 'signin';
    updateAuthModeUi();
    renderAccountState();
    showToast(submittedMode === 'signup' ? 'Conta criada e conectada.' : 'Conta conectada.');
    window.setTimeout(() => ($('#resumeDialog').open ? $('#resumeDialogTitle') : $('#signedInTitle')).focus(), 0);
  } catch (error) {
    showAuthServiceError(error);
  } finally {
    setAuthSubmitting(false, submittedMode);
  }
}

function showPasswordResetRequest() {
  if (authSubmitting) return;
  accountView = 'reset-request';
  $('#passwordResetEmail').value = $('#authEmail').value.trim();
  $('#passwordResetEmail').removeAttribute('aria-invalid');
  $('#passwordResetError').hidden = true;
  $('#passwordResetSuccess').hidden = true;
  renderAccountState();
  $('#passwordResetEmail').focus();
}

function showSignIn() {
  if (authSubmitting || passwordResetSubmitting || passwordUpdateSubmitting) return;
  authMode = 'signin';
  accountView = 'auth';
  clearAuthFeedback();
  updateAuthModeUi();
  renderAccountState();
  $('#authEmail').focus();
}

async function requestPasswordReset(event) {
  event.preventDefault();
  if (passwordResetSubmitting) return;
  const button = $('#passwordResetSubmit');
  const errorBox = $('#passwordResetError');
  const successBox = $('#passwordResetSuccess');
  const emailInput = $('#passwordResetEmail');
  const emailResult = validateEmailAddress(emailInput.value);
  errorBox.hidden = true;
  successBox.hidden = true;
  emailInput.removeAttribute('aria-invalid');
  if (emailResult.error) {
    errorBox.textContent = emailResult.error;
    errorBox.hidden = false;
    emailInput.setAttribute('aria-invalid', 'true');
    emailInput.focus();
    return;
  }
  if (!supabase || cloudState !== 'ready') {
    errorBox.textContent = 'A conexão com a conta ainda não está pronta. Tente novamente em alguns segundos.';
    errorBox.hidden = false;
    return;
  }
  passwordResetSubmitting = true;
  $('#passwordResetRequestForm').setAttribute('aria-busy', 'true');
  button.disabled = true;
  button.setAttribute('aria-busy', 'true');
  button.textContent = 'Enviando…';
  emailInput.disabled = true;
  $('#backToSignInBtn').disabled = true;
  try {
    const redirectTo = `${location.origin}${location.pathname}`;
    const {error} = await supabase.auth.resetPasswordForEmail(emailResult.value, {redirectTo});
    if (error) throw error;
    successBox.textContent = 'Solicitação concluída. Se existir uma conta com este e-mail, você receberá um link para criar uma nova senha. Verifique também spam e lixo eletrônico.';
    successBox.hidden = false;
  } catch (error) {
    errorBox.textContent = authErrorInfo(error).message;
    errorBox.hidden = false;
  } finally {
    passwordResetSubmitting = false;
    $('#passwordResetRequestForm').setAttribute('aria-busy', 'false');
    button.disabled = false;
    button.removeAttribute('aria-busy');
    button.textContent = 'Reenviar link de recuperação';
    emailInput.disabled = false;
    $('#backToSignInBtn').disabled = false;
  }
}

async function updatePassword(event) {
  event.preventDefault();
  if (passwordUpdateSubmitting) return;
  const password = $('#newPassword').value;
  const confirmation = $('#confirmNewPassword').value;
  const button = $('#passwordUpdateSubmit');
  const errorBox = $('#passwordUpdateError');
  errorBox.hidden = true;
  for (const id of ['newPassword', 'confirmNewPassword']) $(`#${id}`).removeAttribute('aria-invalid');
  const passwordResult = validatePassword(password);
  if (passwordResult.error) {
    errorBox.textContent = passwordResult.error;
    errorBox.hidden = false;
    $('#newPassword').setAttribute('aria-invalid', 'true');
    $('#newPassword').focus();
    return;
  }
  if (!confirmation) {
    errorBox.textContent = 'Confirme a nova senha.';
    errorBox.hidden = false;
    $('#confirmNewPassword').setAttribute('aria-invalid', 'true');
    $('#confirmNewPassword').focus();
    return;
  }
  if (password !== confirmation) {
    errorBox.textContent = 'As senhas não são iguais.';
    errorBox.hidden = false;
    $('#confirmNewPassword').setAttribute('aria-invalid', 'true');
    $('#confirmNewPassword').focus();
    return;
  }
  if (!supabase || !session || cloudState !== 'ready') {
    errorBox.textContent = 'Sua sessão de recuperação expirou. Solicite um novo link.';
    errorBox.hidden = false;
    return;
  }
  passwordUpdateSubmitting = true;
  $('#passwordUpdateForm').setAttribute('aria-busy', 'true');
  button.disabled = true;
  button.setAttribute('aria-busy', 'true');
  button.textContent = 'Salvando…';
  $('#newPassword').disabled = true;
  $('#confirmNewPassword').disabled = true;
  try {
    const {error} = await supabase.auth.updateUser({password});
    if (error) throw error;
    accountView = 'auth';
    $('#passwordUpdateForm').reset();
    history.replaceState({}, document.title, location.pathname);
    renderAccountState();
    showToast('Senha atualizada. Sua conta está conectada.');
    resumeLibrary?.handleAuthChange();
    window.setTimeout(() => ($('#resumeDialog').open ? $('#resumeDialogTitle') : $('#signedInTitle')).focus(), 0);
  } catch (error) {
    const message = authErrorInfo(error).message;
    if (isExpiredAuthSession(error)) {
      const recoveryEmail = session?.user?.email || $('#authEmail').value.trim();
      applySession(null);
      if (recoveryEmail) $('#passwordResetEmail').value = recoveryEmail;
      showPasswordResetError(message);
    } else {
      errorBox.textContent = message;
      errorBox.hidden = false;
      if (authErrorInfo(error).field === 'password') {
        $('#newPassword').setAttribute('aria-invalid', 'true');
        window.setTimeout(() => $('#newPassword').focus(), 0);
      }
    }
  } finally {
    passwordUpdateSubmitting = false;
    $('#passwordUpdateForm').setAttribute('aria-busy', 'false');
    button.disabled = false;
    button.removeAttribute('aria-busy');
    button.textContent = 'Salvar nova senha';
    $('#newPassword').disabled = false;
    $('#confirmNewPassword').disabled = false;
  }
}

async function syncFromCloud() {
  if (!supabase || !session || !navigator.onLine || syncInFlight) return false;
  const client = supabase;
  const userId = session.user.id;
  const scopeVersion = dataScopeVersion;
  syncInFlight = true;
  setSyncState('syncing', 'Sincronizando');
  try {
    const currentEmail = String(session.user.email || '').trim().toLowerCase();
    const legacyOwner = userStorage.isLegacyOwnerUser(userId) || currentEmail === legacyProfileOwnerEmail;
    const legacyRecords = userStorage.legacyRecords();
    if (!legacyOwner && legacyRecords.length) {
      const cleanLocal = purgeLegacyLocalState({records, outbox, legacyRecords});
      records = cleanLocal.records;
      outbox = cleanLocal.outbox;
      if (cleanLocal.removedIds.length) {
        saveLocalRecords();
        saveOutbox();
      }
    }
    const initialFlushSucceeded = await flushOutbox(true);
    if (!isCurrentDataScope(userId, scopeVersion)) return false;
    if (!initialFlushSucceeded && outbox.length) throw new Error('Pending local changes');
    let cloudRows = await readCloudJobs(client, userId, () => isCurrentDataScope(userId, scopeVersion));
    if (!isCurrentDataScope(userId, scopeVersion)) return false;
    if (!legacyOwner) {
      const contaminated = findLegacyContamination({
        legacyRecords,
        cloudRows,
        targetUserId: userId
      }).filter(match => match.sameId);
      if (contaminated.length) {
        const contaminatedIds = new Set(contaminated.map(match => match.id).filter(Boolean));
        for (const id of contaminatedIds) {
          const {error: cleanupError} = await client
            .from('job_applications')
            .delete()
            .eq('id', id)
            .eq('user_id', userId);
          if (cleanupError) throw cleanupError;
        }
        if (!isCurrentDataScope(userId, scopeVersion)) return false;
        const cleanLocal = purgeLegacyLocalState({
          records,
          outbox,
          legacyRecords: [...contaminatedIds].map(id => ({id}))
        });
        records = cleanLocal.records;
        outbox = cleanLocal.outbox;
        saveLocalRecords();
        saveOutbox();
        cloudRows = cloudRows.filter(row => !contaminatedIds.has(row.id));
        showToast(`${contaminatedIds.size} ${contaminatedIds.size === 1 ? 'registro de outra conta foi removido' : 'registros de outra conta foram removidos'}.`);
      }
    }
    const merged = reconcileCloudJobs(records, cloudRows, outbox);
    records = merged.records;
    saveLocalRecords();
    for (const record of merged.repairs) outbox.push({op: 'upsert', id: record.id, record});
    if (merged.repairs.length) saveOutbox();
    reconcileSavedClosures();
    if (outbox.length && !(await flushOutbox(true))) throw new Error('Pending local changes');
    if (!isCurrentDataScope(userId, scopeVersion)) return false;
    render();
    const profileSynced = await syncProfileNow({userId});
    if (!profileSynced && profileSyncPending) throw new Error('Pending profile changes');
    setSyncState('online', 'Sincronizado');
    return true;
  } catch {
    if (isCurrentDataScope(userId, scopeVersion)) setSyncState('error', 'Pendente');
    return false;
  } finally {
    if (isCurrentDataScope(userId, scopeVersion)) {
      syncInFlight = false;
      if (outbox.length) void flushOutbox();
    }
  }
}

async function flushOutbox(force = false) {
  if (!supabase || !session || !navigator.onLine || (!force && syncInFlight)) return false;
  if (!outbox.length) return true;
  const client = supabase;
  const userId = session.user.id;
  const scopeVersion = dataScopeVersion;
  if (outboxFlush?.userId === userId && outboxFlush.scopeVersion === scopeVersion) {
    return outboxFlush.promise;
  }
  const pending = [...outbox];
  const operation = (async () => {
    if (!force) setSyncState('syncing', 'Sincronizando');
    for (const mutation of pending) {
      if (!isCurrentDataScope(userId, scopeVersion)) return false;
      if (!outbox.includes(mutation)) continue;
      let error;
      if (mutation.op === 'delete') {
        ({error} = await deleteCloudJob(client, userId, mutation.id));
      } else {
        const record = mutation.record;
        const result = await saveCloudJob(client, mutation, userId, () => isCurrentDataScope(userId, scopeVersion));
        if (!isCurrentDataScope(userId, scopeVersion)) return false;
        error = result.error;
        if (result.deleted && outbox.includes(mutation)) {
          records = records.filter(item => item.id !== record.id);
          saveLocalRecords();
          render();
        } else if (!error && result.payload && result.payload !== record) {
          const index = records.findIndex(item => item.id === record.id);
          if (index >= 0) {
            records[index] = (mutation.postingCheckOnly || mutation.reviewDiscoveryOnly || mutation.reviewReplyOnly) && records[index] === record ? result.payload : mergeProcessHistory(records[index], result.payload);
            saveLocalRecords();
            render();
          }
        }
      }
      if (!isCurrentDataScope(userId, scopeVersion)) return false;
      if (error) {
        setSyncState('error', 'Pendente');
        return false;
      }
      outbox = outbox.filter(item => item !== mutation);
      saveOutbox();
      if (mutation.op === 'delete') userStorage.forgetDeletion(mutation.id, userId);
    }
    if (isCurrentDataScope(userId, scopeVersion)) setSyncState('online', 'Sincronizado');
    return true;
  })();
  const entry = {userId, scopeVersion, promise: operation};
  outboxFlush = entry;
  let succeeded = false;
  try {
    succeeded = await operation;
  } finally {
    if (outboxFlush === entry) outboxFlush = null;
  }
  if (succeeded && isCurrentDataScope(userId, scopeVersion) && outbox.length) return flushOutbox(force);
  return succeeded;
}

function toggleAuthMode() {
  if (authSubmitting) return;
  authMode = authMode === 'signin' ? 'signup' : 'signin';
  clearAuthFeedback();
  updateAuthModeUi();
}

async function signOut() {
  if (signOutSubmitting) return;
  const button = $('#signOutBtn');
  const errorBox = $('#signOutError');
  errorBox.hidden = true;
  if (!supabase || cloudState !== 'ready') {
    errorBox.textContent = 'A conexão com a conta não está disponível. Tente novamente.';
    errorBox.hidden = false;
    return;
  }
  signOutSubmitting = true;
  $('#signedInState').setAttribute('aria-busy', 'true');
  button.disabled = true;
  button.textContent = 'Saindo…';
  try {
    const {error} = await supabase.auth.signOut();
    if (error) throw error;
    applySession(null);
    accountView = 'auth';
    authMode = 'signin';
    updateAuthModeUi();
    renderAccountState();
    showToast('Você saiu da conta.');
    window.setTimeout(() => $('#authEmail').focus(), 0);
  } catch (error) {
    errorBox.textContent = authErrorInfo(error).message;
    errorBox.hidden = false;
  } finally {
    signOutSubmitting = false;
    $('#signedInState').setAttribute('aria-busy', 'false');
    button.disabled = false;
    button.textContent = 'Sair da conta';
  }
}

function clearJobFilters() {
  $('#searchFilter').value = '';
  for (const id of ['statusFilter', 'sourceFilter', 'responseFilter', 'priorityFilter']) $(`#${id}`).value = '';
  render();
}

function showViewFromLocation({focus = false} = {}) {
  activeView = Object.keys(VIEW_HASHES).find(view => VIEW_HASHES[view] === location.hash) || 'dashboard';
  const workflow = ['pipeline', 'review', 'applied', 'followups'].includes(activeView);
  for (const pane of $$('[data-page]')) pane.hidden = !pane.dataset.page.split(' ').includes(activeView);
  for (const tab of $$('[data-nav-view], [data-workflow-view]')) {
    const active = tab.dataset.navView === (workflow ? 'pipeline' : activeView) || tab.dataset.workflowView === activeView;
    if (active) tab.setAttribute('aria-current', 'page');
    else tab.removeAttribute('aria-current');
  }
  if (activeView === 'pipeline' && pendingPipelineFilter) {
    ensureSelectValue($('#statusFilter'), pendingPipelineFilter);
    $('#statusFilter').value = pendingPipelineFilter;
    pendingPipelineFilter = '';
    renderJobs();
    updateFilterCount();
  }
  renderCompanies();
  if (workflow) updatePipelineBrief(filteredRecords());
  jobDiscovery[activeView]?.activate();
  if (!focus) return;
  $('main > [data-page]:not([hidden]) h2[tabindex="-1"]')?.focus({preventScroll: true});
  window.scrollTo({top: 0, behavior: 'instant'});
}

function setupEvents() {
  $('#reviewForm').addEventListener('submit', saveReviewReply);
  $('#closeReview').addEventListener('click', () => $('#reviewDialog').close());
  $('#reviewQueue').addEventListener('click', event => {
    const id = event.target.closest('[data-review-id]')?.dataset.reviewId;
    if (id) openReview(records.find(record => record.id === id));
  });
  $('#openJobReview').addEventListener('click', () => openReview(records.find(record => record.id === $('#id').value)));
  $('#checkAllPostings').addEventListener('click', () => verifySavedPostings(false));
  $('#checkOnePosting').addEventListener('click', () => verifySavedPostings(true));
  $('#jobLink').addEventListener('input', () => renderPostingCheck(records.find(r => r.id === $('#id').value)));
  $('#findRecommendations').addEventListener('click', findRecommendations);
  $('#recommendationCards').addEventListener('click', event => {
    const card = event.target.closest('[data-posting-key]');
    if (!card) return;
    const job = recommendationJobFromKey(card.dataset.postingKey);
    if (!job) return;
    if (event.target.closest('[data-recommendation-save]')) {
      event.preventDefault();
      saveRecommendationFromDashboard(job);
      return;
    }
    if (event.target.closest('[data-recommendation-prepare]')) {
      event.preventDefault();
      prepareDiscoveredJob(job);
    }
  });
  for (const id of ['newDesktopBtn', 'emptyNewBtn']) $(`#${id}`).addEventListener('click', () => openJobForm());
  $('#closeJobDialog').addEventListener('click', () => jobDialog.close());
  $('#prepareSavedJobBtn').addEventListener('click', () => {
    const draft = new FormData(jobForm);
    prepareDiscoveredJob({
      company: draft.get('company'), title: draft.get('role'),
      description: draft.get('jobDescription'), link: draft.get('jobLink')
    });
  });
  $('#status').addEventListener('change', () => {
    updateApplicationDateField();
    renderPostingCheck(records.find(r => r.id === $('#id').value));
  });
  $('#closeEmailDialog').addEventListener('click', () => emailDialog.close());
  $('#emailForm').addEventListener('submit', event => {
    event.preventDefault();
    if (saveJobEmail()) $('#emailStatus').textContent = 'Rascunho salvo nesta vaga.';
  });
  $('#generateJobEmail').addEventListener('click', generateJobEmail);
  for (const id of ['emailTo', 'emailSubject', 'emailBody']) $(`#${id}`).addEventListener('input', updateEmailLinks);
  for (const id of ['openEmailApp', 'openGmail']) $(`#${id}`).addEventListener('click', prepareEmailLink);
  $('#emailResumesBtn').addEventListener('click', openResumeLibrary);
  $('#copyJobEmail').addEventListener('click', async () => {
    const draft = emailFields();
    await copyTextToClipboard(`${draft.subject}\n\n${draft.body}`);
    $('#emailStatus').textContent = 'Assunto e mensagem copiados.';
  });
  $('#confirmEmailSent').addEventListener('click', confirmEmailSent);
  $('#reportPeriodBtn').addEventListener('click', () => {
    const panel = $('#reportPeriod');
    panel.hidden = !panel.hidden;
    $('#reportPeriodBtn').setAttribute('aria-expanded', String(!panel.hidden));
  });
  for (const id of ['reportFrom', 'reportTo']) $(`#${id}`).addEventListener('change', renderSearchReport);
  $('#clearReportDates').addEventListener('click', () => {
    $('#reportFrom').value = '';
    $('#reportTo').value = '';
    renderSearchReport();
    $('#reportFrom').focus();
  });
  $('#downloadReportBtn').addEventListener('click', downloadSearchReport);
  $('#dateApplied').addEventListener('input', () => {
    $('#dateApplied').setCustomValidity('');
    $('#eventDate').min = $('#dateApplied').value;
  });
  $('#openEventEditor').addEventListener('click', () => openEventEditor());
  $('#cancelEvent').addEventListener('click', () => {
    closeEventEditor();
    $('#openEventEditor').focus();
  });
  $('#eventType').addEventListener('change', () => {
    $('#eventError').hidden = true;
    renderEventFields();
    $('#eventStage').value = '';
  });
  $('#historyList').addEventListener('click', event => {
    const button = event.target.closest('[data-history-id]');
    const record = records.find(item => item.id === $('#id').value);
    const entry = processEvents(record).find(item => item.id === button?.dataset.historyId);
    if (entry) openEventEditor(entry);
  });
  $('#resumeBtn').addEventListener('click', openResumeLibrary);
  $('#profileBtn').addEventListener('click', openProfileAnalyzer);
  $('#closeProfileDialog').addEventListener('click', () => profileDialog.close());
  profileDialog.addEventListener('close', clearAnalysisImport);
  $('#profileSignInBtn').addEventListener('click', () => { profileDialog.close(); if (!accountDialog.open) accountDialog.showModal(); });
  $('#fitAnalysisForm').addEventListener('submit', runFitAnalysis);
  $('#importJobLinkBtn').addEventListener('click', () => void fillAnalysisFromImport());
  $('#analysisJobLink').addEventListener('keydown', event => {
    if (event.key !== 'Enter') return;
    event.preventDefault();
    void fillAnalysisFromImport();
  });
  $('#importJobScreenshotsBtn').addEventListener('click', () => $('#jobScreenshots').click());
  $('#jobScreenshots').addEventListener('change', event => {
    const files = [...event.target.files];
    event.target.value = '';
    if (files.length) void fillAnalysisFromImport(files);
  });
  $('#undoJobImportBtn').addEventListener('click', undoAnalysisImport);
  $('#useAnalysisBtn').addEventListener('click', useAnalysisInNewJob);
  $('#prepareResumeDraft').addEventListener('click', prepareResumeDraft);
  $('#exportResumeDraft').addEventListener('click', () => printDraft($('#resumeDraft').value, 'CV', suggestResume(lastAnalysis?.description || '')?.resume.language_code));
  $('#skillConfirmation').addEventListener('submit', async event => {
    event.preventDefault();
    const form = event.target;
    const owner = session?.user.id;
    const fields = new FormData(form);
    try {
      await queueProfileWrite(async () => {
        if (!owner || session?.user.id !== owner) return;
        const source = confirmedSkillSource(userProfile, {name:fields.get('skill'), level:fields.get('level'), evidence:fields.get('evidence')});
        await persistMasterProfile(upsertMasterProfileSource(userProfile,source),owner);
        if (session?.user.id === owner) form.reset();
      });
    } catch { showToast('Não foi possível salvar a competência.'); }
  });
  $('#linkedInImport').addEventListener('change', async event => {
    const file = event.target.files[0];
    const owner = session?.user.id;
    const strict = $('#strictSearchPreset').checked;
    event.target.value = '';
    if (!owner || !file) return;
    try {
      if (file.size > 1048576) throw Error();
      const source = linkedInSkillSource(JSON.parse(await file.text()), {seniorQa: strict});
      await queueProfileWrite(async () => {
        if (session?.user.id !== owner) return;
        await persistMasterProfile(upsertMasterProfileSource(userProfile, source), owner);
        $('#linkedInImportStatus').textContent = source.profile.linkedInEntries.length + ' competências salvas.';
      });
    } catch { if (session?.user.id === owner) $('#linkedInImportStatus').textContent = 'Importação falhou. Confira o arquivo de competências.'; }
  });
  $('#generateCoverLetterBtn').addEventListener('click', generateCoverLetter);
  $('#copyCoverLetterBtn').addEventListener('click', () => void copyCoverLetter());
  $('#downloadCoverLetterBtn').addEventListener('click', downloadCoverLetter);
  $('#exportCoverLetterPdfBtn').addEventListener('click', exportCoverLetterPdf);
  for (const id of ['analysisJobTitle', 'analysisJobDescription', 'analysisJobLink']) $(`#${id}`).addEventListener('input', () => {
    clearAnalysisImport();
    invalidateAnalysis();
    saveAnalysisDraft();
    if (id === 'analysisJobLink') refreshAnalysisDuplicate();
  });
  $('#coverLetterCompany').addEventListener('input', saveAnalysisDraft);
  $('#accountBtn').addEventListener('click', () => accountDialog.showModal());
  $('#closeAccountDialog').addEventListener('click', () => accountDialog.close());
  $('#filterBtn').addEventListener('click', () => {
    const panel = $('#filterPanel');
    panel.hidden = !panel.hidden;
    $('#filterBtn').setAttribute('aria-expanded', String(!panel.hidden));
    if (!panel.hidden) window.setTimeout(() => $('#statusFilter').focus(), 0);
  });
  $('#clearFilters').addEventListener('click', clearJobFilters);
  $('#emptyClearFiltersBtn').addEventListener('click', clearJobFilters);
  $('#companyFilters').addEventListener('input', renderCompanies);
  $('#companyFilters').addEventListener('submit', event => event.preventDefault());
  $('#companyClear').addEventListener('click', () => {
    $('#companyFilters').reset();
    renderCompanies();
    $('#companySearch').focus();
  });
  $('#searchFilter').addEventListener('input', renderJobs);
  for (const id of ['statusFilter', 'sourceFilter', 'responseFilter', 'priorityFilter']) $(`#${id}`).addEventListener('change', render);
  $('#mainContent').addEventListener('click', event => {
    const pipelineFocus = event.target.closest('[data-pipeline-focus]');
    if (pipelineFocus?.dataset.pipelineFocus === 'prepare') pendingPipelineFilter = 'Para aplicar';
    const health = event.target.closest('[data-open-health]');
    if (health) {
      const panel = document.getElementById(health.dataset.openHealth);
      if (panel) panel.open = true;
      panel?.scrollIntoView({behavior: 'smooth', block: 'nearest'});
      return;
    }
    const button = event.target.closest('[data-edit-id]');
    if (!button) return;
    const record = records.find(item => item.id === button.dataset.editId);
    if (record) openJobForm(record);
  });
  $('#sourceStats').addEventListener('click', event => {
    const button = event.target.closest('[data-source-value]');
    if (!button) return;
    ensureSelectValue($('#sourceFilter'), button.dataset.sourceValue);
    $('#sourceFilter').value = button.dataset.sourceValue;
    location.hash = VIEW_HASHES.pipeline;
    render();
  });
  jobForm.addEventListener('submit', submitJob);
  jobForm.addEventListener('input', event => {
    if (!['company', 'jobLink', 'sourceDetail'].includes(event.target.name)) return;
    const verification = $('#postingVerification');
    if (verification.dataset.error === 'true') {
      verification.hidden = true;
      delete verification.dataset.error;
    }
  });
  $('#deleteJobBtn').addEventListener('click', () => deleteRecord($('#id').value));
  $('#authForm').addEventListener('submit', submitAuth);
  $('#toggleAuthMode').addEventListener('click', toggleAuthMode);
  $('#forgotPasswordBtn').addEventListener('click', showPasswordResetRequest);
  $('#signupSuccessSignInBtn').addEventListener('click', showSignIn);
  $('#authEmail').addEventListener('input', () => handleAuthFieldInput('email'));
  $('#authPassword').addEventListener('input', () => handleAuthFieldInput('password'));
  $('#passwordResetEmail').addEventListener('input', () => { $('#passwordResetEmail').removeAttribute('aria-invalid'); $('#passwordResetError').hidden = true; $('#passwordResetSuccess').hidden = true; });
  for (const id of ['newPassword', 'confirmNewPassword']) $(`#${id}`).addEventListener('input', () => { $(`#${id}`).removeAttribute('aria-invalid'); $('#passwordUpdateError').hidden = true; });
  $('#passwordResetRequestForm').addEventListener('submit', requestPasswordReset);
  $('#backToSignInBtn').addEventListener('click', showSignIn);
  $('#passwordUpdateForm').addEventListener('submit', updatePassword);
  $('#retryCloudBtn').addEventListener('click', () => location.reload());
  $('#signOutBtn').addEventListener('click', signOut);
  $('#syncNowBtn').addEventListener('click', async () => {
    const synced = await syncFromCloud();
    showToast(synced ? 'Sincronização concluída' : 'Não foi possível sincronizar agora.');
  });
  $('#backupBtn').addEventListener('click', exportBackup);
  $('#csvBtn').addEventListener('click', exportCsv);
  $('#importBtn').addEventListener('click', () => $('#importFile').click());
  $('#importFile').addEventListener('cancel', () => { $('#replaceLocalBackup').checked = false; });
  $('#importFile').addEventListener('change', event => event.target.files[0] && importBackup(event.target.files[0]));
  window.addEventListener('hashchange', () => showViewFromLocation({focus: true}));
  document.addEventListener('keydown', event => {
    if (event.key !== 'Escape' || $('#filterPanel').hidden) return;
    $('#filterPanel').hidden = true;
    $('#filterBtn').setAttribute('aria-expanded', 'false');
    $('#filterBtn').focus();
  });
  window.addEventListener('storage', event => {
    const id = userStorage.deletedIdForKey(event.key);
    if (!id || !event.newValue) return;
    records = records.filter(record => record.id !== id);
    if (jobDialog.open && $('#id').value === id) jobDialog.close();
    if (emailDialog.open && emailJobId === id) emailDialog.close();
    queueMutation({op: 'delete', id});
    render();
  });
  window.addEventListener('offline', () => {
    $('#offlineBanner').hidden = false;
    setSyncState('error', 'Offline');
    resumeLibrary?.handleConnectivityChange();
  });
  window.addEventListener('online', () => {
    $('#offlineBanner').hidden = true;
    resumeLibrary?.handleConnectivityChange();
    void syncFromCloud();
  });
}

async function init() {
  setupSelects();
  for (const mode of ['search', 'import', 'applied']) {
    jobDiscovery[mode] = createJobDiscovery({
      root: $(`#${mode}Page`), mode,
      getUserId: () => session?.user?.id || null,
      getProfile: () => session ? activeProfile() : null,
      getRecords: () => records,
      persist: persistDiscoveredJobs, enqueueReview: enqueueReviewJobs,
      discard: discardPendingJob,
      prepare: prepareDiscoveredJob,
      suggestResume, announce: showToast, openResumes: openResumeLibrary, escapeHtml, formatDate
    });
  }
  resumeService = createResumeService({getClient: () => supabase});
  profileService = createProfileService({getClient: () => supabase});
  resumeLibrary = createResumeLibrary({
    document,
    service: resumeService,
    getSession: () => session,
    getCloudState: () => cloudState,
    openAccount: () => { if (!accountDialog.open) accountDialog.showModal(); },
    showToast,
    onResumesChanged: updateResumeOptions,
    onStateChange: handleResumeLibraryState,
    prepareProfile: prepareProfileFromResumeFile,
    onProfileReady: storePreparedProfile
  });
  setupEvents();
  updateAuthModeUi();
  renderBaseProfile();
  renderProfileAccess();
  showViewFromLocation();
  render();
  if (location.hash === '#curriculos') openResumeLibrary();
  if (location.hash === '#aderencia') openProfileAnalyzer();
  $('#offlineBanner').hidden = navigator.onLine;
  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
    try { await navigator.serviceWorker.register('./sw.js', {updateViaCache: 'none'}); } catch { /* PWA still works online */ }
  }
  await initCloud();
}

void init();
