import {analyzeJobDescription, visibleSkillsByGroup} from './profile-data.js?v=18';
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
import {applicationFormDefaults, applicationRecords, ensureApplicationDate, trackedRecords} from './job-metrics.js?v=18';
import {followupTiming, groupPipelineRecords} from './job-pipeline.js?v=18';
import {createUserStorage} from './user-storage.js?v=18';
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
  upsertResumeProfile
} from './user-profile.js?v=18';
import {findLegacyContamination, purgeLegacyLocalState} from './account-isolation.js?v=18';

const LEGACY_RESUME_OPTIONS = ['Não enviado'];

const OPTIONS = {
  status: ['Vaga salva', 'Avaliando', 'Para aplicar', 'Aplicada', 'Confirmação recebida', 'Triagem', 'Entrevista RH', 'Entrevista técnica', 'Desafio técnico', 'Entrevista final', 'Oferta recebida', 'Contratada', 'Rejeitada', 'Sem resposta', 'Retirada', 'Descartada'],
  source: ['LinkedIn', 'Site da empresa', 'Indicação', 'Recruiter/Headhunter', 'Indeed', 'Glassdoor', 'Gupy', 'Vagas.com', 'Comunidade/Grupo', 'Outro'],
  response: ['Não se aplica', 'Aguardando', 'Resposta positiva', 'Resposta negativa', 'Sem resposta'],
  priority: ['Alta', 'Média', 'Baixa'],
  resumeUsed: [...LEGACY_RESUME_OPTIONS],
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
const cloudConfig = window.JOB_TRACKER_CONFIG || {};
const cloudEnabled = Boolean(cloudConfig.supabaseUrl && cloudConfig.supabaseAnonKey && !cloudConfig.supabaseUrl.includes('COLE_'));
const legacyProfileOwnerEmail = String(cloudConfig.legacyProfileOwnerEmail || '').trim().toLowerCase();

const userStorage = createUserStorage({
  storage: localStorage,
  initialRecords: INITIAL_RECORDS,
  legacyOwnerEmail: legacyProfileOwnerEmail,
  normalizeRecord(record) {
    if (!record || typeof record !== 'object') return null;
    return {
      ...record,
      id: isUuid(record.id) ? record.id : uid(),
      updatedAt: record.updatedAt || new Date().toISOString()
    };
  }
});
// Do not render any persisted namespace before Supabase resolves the account.
// This prevents a stale anonymous/legacy cache from flashing on screen.
let records = [];
let outbox = [];
let analysisDraft = {};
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

function saveLocalRecords() {
  if (!userStorage.saveRecords(records)) showToast('Não foi possível salvar neste aparelho.');
}

function saveOutbox() {
  userStorage.saveOutbox(outbox);
}

function uid() {
  return globalThis.crypto?.randomUUID?.() || `00000000-0000-4000-8000-${Date.now().toString().padStart(12, '0').slice(-12)}`;
}

function localToday() {
  const now = new Date();
  return new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
}

function addDays(value, days) {
  if (!value) return '';
  const date = new Date(`${value}T12:00:00`);
  date.setDate(date.getDate() + days);
  return date.toISOString().slice(0, 10);
}

function dayDiff(from, to = localToday()) {
  if (!from) return null;
  return Math.floor((new Date(`${to}T12:00:00`) - new Date(`${from}T12:00:00`)) / 86400000);
}

function formatDate(value, compact = false) {
  if (!value) return '—';
  return new Intl.DateTimeFormat('pt-BR', compact ? {day: '2-digit', month: 'short'} : {}).format(new Date(`${value}T12:00:00`));
}

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>'"]/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;',"'":'&#39;','"':'&quot;'}[char]));
}

function isTerminal(record) {
  return ['Contratada', 'Rejeitada', 'Retirada', 'Descartada'].includes(record.status);
}

function statusTone(status) {
  if (['Oferta recebida', 'Contratada'].includes(status)) return 'success';
  if (status?.startsWith('Entrevista') || ['Desafio técnico', 'Triagem'].includes(status)) return 'purple';
  if (['Rejeitada', 'Sem resposta', 'Retirada', 'Descartada'].includes(status)) return 'danger';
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
  populateSelect('priorityFilter', OPTIONS.priority, 'Todas');
  for (const key of ['status', 'source', 'response', 'priority', 'resumeUsed', 'contract', 'currency']) populateSelect(key, OPTIONS[key]);
}

function updateResumeOptions(resumes = []) {
  const historical = records.map(record => record.resumeUsed).filter(Boolean);
  const personal = resumes
    .filter(resume => resume?.title)
    .map(resume => {
      const language = resumeLanguageLabel(resume.language_code);
      const target = String(resume.target_role || '').trim();
      return `${resume.title} — ${language}${target ? ` · ${target}` : ''}`;
    });
  OPTIONS.resumeUsed = [...new Set([...LEGACY_RESUME_OPTIONS, ...personal, ...historical])];
  populateSelect('resumeUsed', OPTIONS.resumeUsed);
}

function ensureSelectValue(select, value) {
  if (!select || !value || [...select.options].some(option => option.value === value)) return;
  const option = document.createElement('option');
  option.value = value;
  option.textContent = value;
  select.append(option);
}

function filteredRecords() {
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
    return (!query || haystack.includes(query)) && Object.entries(filters).every(([key, value]) => !value || record[key] === value);
  }).sort((a, b) => {
    const aLate = a.followupDate && a.response === 'Aguardando' && dayDiff(a.followupDate) > 0 ? 0 : 1;
    const bLate = b.followupDate && b.response === 'Aguardando' && dayDiff(b.followupDate) > 0 ? 0 : 1;
    return aLate - bLate || (rank[a.priority] ?? 9) - (rank[b.priority] ?? 9) || (b.dateFound || '').localeCompare(a.dateFound || '');
  });
}

function hasActiveJobFilters() {
  return Boolean(
    $('#searchFilter').value.trim()
    || ['statusFilter', 'sourceFilter', 'responseFilter', 'priorityFilter'].some(id => $(`#${id}`).value)
  );
}

function renderMetrics() {
  const tracked = trackedRecords(records);
  const applied = applicationRecords(records);
  const replies = applied.filter(record => ['Resposta positiva', 'Resposta negativa'].includes(record.response));
  const interviews = records.filter(record => ['Triagem', 'Entrevista RH', 'Entrevista técnica', 'Desafio técnico', 'Entrevista final'].includes(record.status));
  const followups = records.filter(record => record.followupDate && record.response === 'Aguardando' && !isTerminal(record));
  const overdue = followups.filter(record => dayDiff(record.followupDate) > 0);
  $('#metricApplied').textContent = tracked.length;
  $('#metricApplications').textContent = applied.length;
  $('#metricResponse').textContent = applied.length ? `${Math.round(replies.length / applied.length * 100)}%` : '0%';
  $('#metricInterview').textContent = interviews.length;
  $('#metricFollowups').textContent = followups.length;
  $('#heroSummary').textContent = overdue.length
    ? `${overdue.length} ${overdue.length === 1 ? 'follow-up atrasado precisa' : 'follow-ups atrasados precisam'} da sua atenção agora.`
    : interviews.length
      ? `${interviews.length} ${interviews.length === 1 ? 'processo seletivo está ativo' : 'processos seletivos estão ativos'}; acompanhe os próximos passos.`
      : tracked.length
        ? 'Seu pipeline está em dia. Continue priorizando as vagas com melhor aderência.'
        : 'Adicione sua primeira vaga para organizar candidaturas, prazos e retornos.';
}

function renderJobs() {
  const list = filteredRecords();
  const groups = groupPipelineRecords(list, {today: localToday()});
  const activeFilters = hasActiveJobFilters();
  const totalLabel = `${list.length} ${list.length === 1 ? 'vaga' : 'vagas'}`;
  $('#resultCount').textContent = totalLabel;
  $('#emptyState').hidden = list.length > 0;
  $('#jobList').innerHTML = groups.map(group => {
    const headingId = `pipeline-group-${group.id}`;
    const cards = group.records.map(record => {
      const fit = Math.max(0, Math.min(100, Number(record.fit) || 0));
      const timing = followupTiming(record, localToday());
      const next = record.nextAction || (record.followupDate ? `Fazer follow-up em ${formatDate(record.followupDate)}` : 'Defina a próxima ação');
      const priority = record.priority || 'Não informada';
      const aria = [
        `Abrir vaga ${record.company || 'sem empresa'}, ${record.role || 'sem cargo'}`,
        `status ${record.status || 'não informado'}`,
        `prioridade ${priority}`,
        fit ? `aderência ${fit} por cento` : '',
        timing.state !== 'none' ? timing.label : '',
        `próxima ação: ${next}`
      ].filter(Boolean).join('. ');
      return `<article class="job-card">
        <button class="job-card-button" type="button" data-edit-id="${escapeHtml(record.id)}" aria-label="${escapeHtml(aria)}">
          <div class="job-identity">
            <span class="job-company">${escapeHtml(record.company || 'Empresa não informada')}</span>
            <p class="job-role">${escapeHtml(record.role || 'Cargo não informado')}</p>
          </div>
          <div class="job-meta">
            <span class="chip ${statusTone(record.status)}">${escapeHtml(record.status || 'Sem status')}</span>
            <span class="chip">${escapeHtml(record.source || 'Origem não informada')}</span>
            <span class="priority-label ${priorityClass(priority)}">Prioridade ${escapeHtml(priority)}</span>
            ${fit ? `<span class="fit-badge">${fit}% aderência</span>` : ''}
          </div>
          <div class="job-next">
            <span>Próxima ação</span>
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

function renderFollowups() {
  const list = records.filter(record => record.followupDate && record.response === 'Aguardando' && !isTerminal(record))
    .sort((a, b) => a.followupDate.localeCompare(b.followupDate)).slice(0, 7);
  $('#followupList').innerHTML = list.length ? list.map(record => {
    const timing = followupTiming(record, localToday());
    return `<button class="followup-item" type="button" data-edit-id="${escapeHtml(record.id)}" aria-label="Abrir ${escapeHtml(record.company)}, follow-up ${escapeHtml(timing.label)}">
      <span><strong>${escapeHtml(record.company)}</strong><span>${escapeHtml(record.role)}</span></span>
      <span class="followup-date ${timing.state}">${escapeHtml(timing.label)}</span>
    </button>`;
  }).join('') : '<p class="empty-inline">Nenhum follow-up pendente. Você está em dia.</p>';
}

function renderSourceStats() {
  const tracked = trackedRecords(records);
  const applied = applicationRecords(records);
  const appliedIds = new Set(applied.map(record => record.id));
  const groups = new Map();
  for (const record of tracked) {
    const source = record.source || 'Não informado';
    const stat = groups.get(source) || {tracked: 0, applications: 0, replies: 0};
    stat.tracked += 1;
    if (appliedIds.has(record.id)) {
      stat.applications += 1;
      if (['Resposta positiva', 'Resposta negativa'].includes(record.response)) stat.replies += 1;
    }
    groups.set(source, stat);
  }
  const list = [...groups.entries()].sort((a, b) => b[1].tracked - a[1].tracked);
  $('#sourceStats').innerHTML = list.length ? list.map(([source, stat]) => {
    const rate = stat.applications ? Math.round(stat.replies / stat.applications * 100) : 0;
    return `<button class="source-item" type="button" data-source-value="${escapeHtml(source)}" aria-label="Filtrar por ${escapeHtml(source)}; taxa de resposta ${rate} por cento">
      <span><strong>${escapeHtml(source)}</strong><span>${stat.replies} ${stat.replies === 1 ? 'resposta' : 'respostas'} em ${stat.applications} ${stat.applications === 1 ? 'candidatura' : 'candidaturas'}</span></span>
      <strong>${rate}%</strong>
      <span class="source-progress" aria-hidden="true"><span style="width:${rate}%"></span></span>
    </button>`;
  }).join('') : '<p class="empty-inline">As taxas aparecerão depois das primeiras candidaturas.</p>';
}

function updateFilterCount() {
  const count = ['statusFilter', 'sourceFilter', 'responseFilter', 'priorityFilter'].filter(id => $(`#${id}`).value).length;
  $('#filterCount').hidden = count === 0;
  $('#filterCount').textContent = count;
}

function render() {
  renderMetrics();
  renderJobs();
  renderFollowups();
  renderSourceStats();
  updateFilterCount();
}

function openJobForm(record = null) {
  jobForm.reset();
  const defaults = {
    id: '', company: '', role: '', jobLink: '', dateFound: localToday(), priority: 'Média', source: 'LinkedIn', sourceDetail: '', contact: '', contactEmail: '',
    dateApplied: '', status: 'Vaga salva', response: 'Não se aplica', responseDate: '', lastInteraction: '', followupDate: '', fit: '', resumeUsed: 'Não enviado',
    nextAction: '', arrangement: '', contract: 'Não informado', salary: '', currency: 'Não informado', notes: ''
  };
  const data = {...defaults, ...(record || {})};
  for (const [key, value] of Object.entries(data)) {
    const field = jobForm.elements.namedItem(key);
    if (field) {
      if (key === 'resumeUsed') ensureSelectValue(field, value);
      field.value = value ?? '';
    }
  }
  $('#jobDialogTitle').textContent = record ? 'Editar vaga' : 'Nova vaga';
  $('#deleteJobBtn').hidden = !record;
  jobDialog.showModal();
  setTimeout(() => $('#company').focus(), 80);
}

function recordFromForm() {
  let record = Object.fromEntries(new FormData(jobForm).entries());
  record.id = record.id || uid();
  record.fit = record.fit === '' ? '' : String(Math.max(0, Math.min(100, Number(record.fit))));
  record.updatedAt = new Date().toISOString();
  record = ensureApplicationDate(record, localToday());
  if (record.dateApplied && record.response === 'Não se aplica') record.response = 'Aguardando';
  if (record.dateApplied && !record.lastInteraction) record.lastInteraction = record.dateApplied;
  if (record.dateApplied && record.response === 'Aguardando' && !record.followupDate) record.followupDate = addDays(record.dateApplied, 7);
  if (['Resposta positiva', 'Resposta negativa'].includes(record.response) && !record.responseDate) record.responseDate = localToday();
  return record;
}

function queueMutation(mutation) {
  outbox = outbox.filter(item => item.id !== mutation.id);
  outbox.push(mutation);
  saveOutbox();
  void flushOutbox();
}

function saveRecord(record) {
  const index = records.findIndex(item => item.id === record.id);
  if (index >= 0) records[index] = record; else records.push(record);
  saveLocalRecords();
  queueMutation({op: 'upsert', id: record.id, record});
  render();
  showToast(index >= 0 ? 'Vaga atualizada' : 'Vaga adicionada');
}

function deleteRecord(id) {
  const record = records.find(item => item.id === id);
  if (!record || !confirm(`Excluir ${record.company} — ${record.role}?`)) return;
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
  const draft = analysisDraft || {};
  if (!$('#analysisJobTitle').value) $('#analysisJobTitle').value = draft.title || '';
  if (!$('#analysisJobDescription').value) $('#analysisJobDescription').value = draft.description || '';
  if (!profileDialog.open) profileDialog.showModal();
  setTimeout(() => (draft.description ? $('#analysisJobDescription') : $('#analysisJobTitle')).focus(), 80);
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
    return `<div class="analysis-breakdown-item"><div><strong>${escapeHtml(labels[item.section] || item.section)}</strong><span>${score}%</span></div><div class="analysis-breakdown-track"><i style="--breakdown-score:${score}%"></i></div><small>${detail}${item.gapCount ? ` · ${item.gapCount} lacuna${item.gapCount === 1 ? '' : 's'}` : ''}</small></div>`;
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

async function copyCoverLetter() {
  const text = $('#coverLetterText').value.trim();
  if (!text) return;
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
  $('#coverLetterStatus').textContent = 'Cover letter copiada para a área de transferência.';
}

function downloadCoverLetter() {
  const text = $('#coverLetterText').value.trim();
  if (!text) return;
  download(coverLetterFilename(lastAnalysis?.title, $('#coverLetterLanguage').value), `${text}\n`, 'text/plain;charset=utf-8');
  $('#coverLetterStatus').textContent = 'Cover letter baixada em formato .txt.';
}

function exportCoverLetterPdf() {
  const text = $('#coverLetterText').value.trim();
  if (!text) return;
  const popup = window.open('', '_blank');
  if (!popup) {
    $('#coverLetterStatus').textContent = 'Permita pop-ups para exportar a cover letter em PDF.';
    return;
  }
  const title = coverLetterFilename(lastAnalysis?.title, $('#coverLetterLanguage').value).replace(/\.txt$/, '');
  const formattedText = escapeHtml(text).replace(/\n/g, '<br>');
  popup.document.write(`<!doctype html><html lang="${$('#coverLetterLanguage').value === 'en' ? 'en' : 'pt-BR'}"><head><meta charset="utf-8"><title>${escapeHtml(title)}</title><style>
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
  $('#coverLetterStatus').textContent = 'Documento aberto para impressão. Escolha “Salvar como PDF”.';
}

function runFitAnalysis(event) {
  event.preventDefault();
  const profile = activeProfile();
  if (!session || !profile) {
    renderProfileAccess();
    return;
  }
  const title = $('#analysisJobTitle').value.trim();
  const description = $('#analysisJobDescription').value.trim();
  const result = analyzeJobDescription(description, {profile, title});
  lastAnalysis = {...result, title, description};
  analysisDraft = {title, description};
  userStorage.saveAnalysisDraft(analysisDraft);

  $('#analysisResult').hidden = false;
  $('#analysisScore').style.setProperty('--score', `${result.score}%`);
  $('#analysisScore').dataset.score = `${result.score}%`;
  $('#analysisScore').setAttribute('aria-label', `Aderência calculada: ${result.score}%`);
  $('#analysisTitle').textContent = result.recommendation.title;
  const coverage = `${result.evaluatedRequirementCount} de ${result.totalRequirementCount} itens da vaga puderam ser comparados com o perfil.`;
  const unmapped = result.unmappedRequirementCount ? ` ${result.unmappedRequirementCount} não ${result.unmappedRequirementCount === 1 ? 'foi mapeado' : 'foram mapeados'} automaticamente e não ${result.unmappedRequirementCount === 1 ? 'entrou' : 'entraram'} na nota.` : '';
  const confidence = `Cobertura automática ${result.coverageLabel} (${result.recognizedCoverage}%).`;
  $('#analysisSummary').textContent = `${result.recommendation.text} ${coverage}${unmapped} ${confidence}`;
  const scoreCard = $('#analysisScoreCard');
  scoreCard.classList.remove('success', 'accent', 'warning', 'danger', 'neutral');
  scoreCard.classList.add(result.recommendation.tone);
  $('#analysisBreakdown').innerHTML = analysisBreakdown(result.scoreBreakdown);
  $('#analysisMatches').innerHTML = analysisItems(result.matches, 'Nenhuma evidência forte foi detectada.');
  $('#analysisPartials').innerHTML = analysisItems(result.partials, 'Nenhuma experiência parcial ou recente detectada.');
  $('#analysisGaps').innerHTML = analysisItems(result.gaps, 'Nenhuma lacuna explícita foi detectada no texto.');
  if (!$('#coverLetterName').value) $('#coverLetterName').value = profile.name || session?.user?.user_metadata?.full_name || '';
  $('#coverLetterPanel').hidden = false;
  $('#coverLetterEditor').hidden = true;
  $('#coverLetterText').value = '';
  $('#coverLetterStatus').textContent = '';
  $('#analysisResult').scrollIntoView({behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start'});
}

function useAnalysisInNewJob() {
  if (!lastAnalysis) return;
  profileDialog.close();
  openJobForm();
  $('#role').value = lastAnalysis.title;
  $('#fit').value = String(lastAnalysis.score);
  const appliedToday = localToday();
  for (const [field, value] of Object.entries(applicationFormDefaults(appliedToday, addDays(appliedToday, 7)))) {
    $(`#${field}`).value = value;
  }
  const strengths = lastAnalysis.matches.map(item => item.label).slice(0, 6).join(', ') || 'não identificados';
  const gaps = lastAnalysis.gaps.map(item => item.label).slice(0, 6).join(', ') || 'nenhuma lacuna explícita';
  $('#notes').value = `Análise local de aderência: ${lastAnalysis.score}%. Pontos fortes: ${strengths}. Lacunas: ${gaps}.`;
  showToast('Candidatura preparada como Aplicada hoje');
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
  const columns = [['company','Empresa'],['role','Vaga'],['jobLink','Link'],['source','Origem'],['sourceDetail','Detalhe da origem'],['contact','Contato'],['contactEmail','E-mail'],['dateFound','Data encontrada'],['dateApplied','Data candidatura'],['status','Status'],['response','Resposta'],['responseDate','Data resposta'],['lastInteraction','Última interação'],['followupDate','Próximo follow-up'],['priority','Prioridade'],['fit','Aderência (%)'],['arrangement','Modalidade/Fuso'],['contract','Contrato'],['salary','Salário'],['currency','Moeda'],['resumeUsed','Currículo'],['nextAction','Próxima ação'],['notes','Observações']];
  const cell = value => `"${String(value ?? '').replaceAll('"', '""')}"`;
  const lines = [columns.map(([, label]) => cell(label)).join(';'), ...records.map(record => columns.map(([key]) => cell(record[key])).join(';'))];
  download(`candidaturas-${localToday()}.csv`, `\ufeff${lines.join('\r\n')}`, 'text/csv;charset=utf-8');
}

async function importBackup(file) {
  try {
    const parsed = JSON.parse(await file.text());
    const incoming = Array.isArray(parsed) ? parsed : parsed.records;
    if (!Array.isArray(incoming)) throw new Error('Formato inválido');
    const replace = confirm('OK: substituir os dados atuais.\nCancelar: adicionar o backup aos dados atuais.');
    const normalized = incoming.map(item => ({...item, id: isUuid(item.id) ? item.id : uid(), updatedAt: item.updatedAt || new Date().toISOString()}));
    if (replace) records = normalized;
    else {
      const byId = new Map(records.map(item => [item.id, item]));
      for (const item of normalized) byId.set(item.id, item);
      records = [...byId.values()];
    }
    saveLocalRecords();
    outbox = records.map(record => ({op: 'upsert', id: record.id, record}));
    saveOutbox();
    render();
    await flushOutbox();
    showToast(`${normalized.length} vagas importadas`);
  } catch {
    alert('Este arquivo não é um backup válido do rastreador.');
  } finally { $('#importFile').value = ''; }
}

function isUuid(value) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value || '');
}

function setSyncState(state, label) {
  const pill = $('#syncPill');
  pill.classList.remove('online', 'syncing', 'error');
  if (state) pill.classList.add(state);
  $('#syncPillText').textContent = label;
  const detail = !navigator.onLine ? 'Offline · alterações protegidas neste aparelho' : session ? (state === 'syncing' ? 'Sincronizando alterações…' : 'Sincronizado com a nuvem') : 'Dados disponíveis neste aparelho';
  $('#syncLabel').textContent = detail;
}

function switchDataContext(nextSession) {
  const nextAccount = nextSession?.user
    ? {id: nextSession.user.id, email: nextSession.user.email || ''}
    : null;
  const nextUserId = nextAccount?.id || null;
  if (userStorage.activeUserId === nextUserId) return false;
  const snapshot = userStorage.switchUser(nextAccount);
  records = snapshot.records;
  outbox = snapshot.outbox;
  analysisDraft = snapshot.analysisDraft;
  userProfile = snapshot.profile;
  profileHydrations = new Map();
  profileRevision += 1;
  profileCloudStatus = nextUserId ? 'loading' : 'idle';
  pendingResumeLibraryState = null;
  profileSyncPending = false;
  authoritativeResumeState = null;
  lastAnalysis = null;
  $('#analysisJobTitle').value = analysisDraft?.title || '';
  $('#analysisJobDescription').value = analysisDraft?.description || '';
  $('#analysisResult').hidden = true;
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
    const {data, error} = await client
      .from('job_applications')
      .select('id,user_id,payload,updated_at')
      .eq('user_id', userId);
    if (error) throw error;
    if (!isCurrentDataScope(userId, scopeVersion)) return false;
    let cloudRows = data || [];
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
    const merged = new Map(records.map(record => [record.id, record]));
    for (const row of cloudRows) {
      const cloudRecord = {...row.payload, id: row.id, updatedAt: row.updated_at};
      const local = merged.get(row.id);
      if (!local || new Date(cloudRecord.updatedAt) > new Date(local.updatedAt || 0)) merged.set(row.id, cloudRecord);
    }
    records = [...merged.values()];
    saveLocalRecords();
    const cloudIds = new Set(cloudRows.map(row => row.id));
    const missing = records.filter(record => !cloudIds.has(record.id));
    if (missing.length) {
      for (const record of missing) {
        outbox = outbox.filter(item => item.id !== record.id);
        outbox.push({op: 'upsert', id: record.id, record});
      }
      saveOutbox();
      const missingFlushSucceeded = await flushOutbox(true);
      if (!missingFlushSucceeded && outbox.length) throw new Error('Pending local changes');
    }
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
      let error;
      if (mutation.op === 'delete') {
        ({error} = await client.from('job_applications').delete().eq('id', mutation.id).eq('user_id', userId));
      } else {
        const record = mutation.record;
        ({error} = await client.from('job_applications').upsert({id: record.id, user_id: userId, payload: record, updated_at: record.updatedAt || new Date().toISOString()}));
      }
      if (!isCurrentDataScope(userId, scopeVersion)) return false;
      if (error) {
        setSyncState('error', 'Pendente');
        return false;
      }
      outbox = outbox.filter(item => item !== mutation);
      saveOutbox();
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

function setMobileView(view, {scroll = true} = {}) {
  const allowed = new Set(['pipeline', 'followups', 'insights']);
  const nextView = allowed.has(view) ? view : 'pipeline';
  document.body.dataset.mobileView = nextView;
  $$('.nav-item[data-view]').forEach(item => {
    const active = item.dataset.view === nextView;
    item.classList.toggle('active', active);
    if (active) item.setAttribute('aria-current', 'page');
    else item.removeAttribute('aria-current');
  });
  if (scroll) {
    $('#mainContent').scrollIntoView({
      behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
      block: 'start'
    });
  }
}

function setupEvents() {
  for (const id of ['newDesktopBtn', 'newMobileBtn', 'emptyNewBtn']) $(`#${id}`).addEventListener('click', () => openJobForm());
  $('#closeJobDialog').addEventListener('click', () => jobDialog.close());
  $('#resumeBtn').addEventListener('click', openResumeLibrary);
  $('#resumeNavBtn').addEventListener('click', openResumeLibrary);
  $('#profileBtn').addEventListener('click', openProfileAnalyzer);
  $('#profileNavBtn').addEventListener('click', openProfileAnalyzer);
  $('#closeProfileDialog').addEventListener('click', () => profileDialog.close());
  $('#profileSignInBtn').addEventListener('click', () => { profileDialog.close(); if (!accountDialog.open) accountDialog.showModal(); });
  $('#fitAnalysisForm').addEventListener('submit', runFitAnalysis);
  $('#useAnalysisBtn').addEventListener('click', useAnalysisInNewJob);
  $('#generateCoverLetterBtn').addEventListener('click', generateCoverLetter);
  $('#copyCoverLetterBtn').addEventListener('click', () => void copyCoverLetter());
  $('#downloadCoverLetterBtn').addEventListener('click', downloadCoverLetter);
  $('#exportCoverLetterPdfBtn').addEventListener('click', exportCoverLetterPdf);
  for (const id of ['analysisJobTitle', 'analysisJobDescription']) $(`#${id}`).addEventListener('input', () => {
    analysisDraft = {title: $('#analysisJobTitle').value, description: $('#analysisJobDescription').value};
    userStorage.saveAnalysisDraft(analysisDraft);
  });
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
  $('#searchFilter').addEventListener('input', renderJobs);
  for (const id of ['statusFilter', 'sourceFilter', 'responseFilter', 'priorityFilter']) $(`#${id}`).addEventListener('change', render);
  $('#jobList').addEventListener('click', event => {
    const button = event.target.closest('[data-edit-id]');
    if (button) openJobForm(records.find(record => record.id === button.dataset.editId));
  });
  $('#followupList').addEventListener('click', event => {
    const button = event.target.closest('[data-edit-id]');
    if (button) openJobForm(records.find(record => record.id === button.dataset.editId));
  });
  $('#sourceStats').addEventListener('click', event => {
    const button = event.target.closest('[data-source-value]');
    if (!button) return;
    ensureSelectValue($('#sourceFilter'), button.dataset.sourceValue);
    $('#sourceFilter').value = button.dataset.sourceValue;
    setMobileView('pipeline');
    render();
  });
  jobForm.addEventListener('submit', event => {
    event.preventDefault();
    if (!jobForm.reportValidity()) return;
    saveRecord(recordFromForm());
    jobDialog.close();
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
  $('#importFile').addEventListener('change', event => event.target.files[0] && importBackup(event.target.files[0]));
  $$('.nav-item[data-view]').forEach(button => button.addEventListener('click', () => setMobileView(button.dataset.view)));
  document.addEventListener('keydown', event => {
    if (event.key !== 'Escape' || $('#filterPanel').hidden) return;
    $('#filterPanel').hidden = true;
    $('#filterBtn').setAttribute('aria-expanded', 'false');
    $('#filterBtn').focus();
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
  setMobileView('pipeline', {scroll: false});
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
