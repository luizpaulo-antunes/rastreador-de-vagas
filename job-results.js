import {isApplication} from './job-metrics.js?v=21';

export const INTERVIEW_STAGES = ['Entrevista RH', 'Entrevista técnica', 'Entrevista final'];
export const PROCESS_STAGES = ['Triagem', ...INTERVIEW_STAGES.slice(0, 2), 'Desafio técnico', 'Entrevista final', 'Oferta recebida'];
export const REJECTION_STAGES = ['Aplicada', ...PROCESS_STAGES];
export const REJECTION_REASONS = ['Perfil ou experiência', 'Senioridade', 'Pretensão salarial', 'Idioma', 'Localização ou disponibilidade', 'Desafio técnico', 'Outro motivo informado'];

export const EVENT_TYPES = {
  confirmation: {label: 'Confirmação de recebimento', status: 'Confirmação recebida'},
  information: {label: 'Pedido de informações', reply: true},
  advance: {label: 'Avanço de etapa', reply: true},
  interview: {label: 'Entrevista realizada', reply: true},
  challenge: {label: 'Desafio entregue', reply: true, status: 'Desafio técnico'},
  rejected: {label: 'Rejeição', reply: true, status: 'Rejeitada', terminal: true},
  cancelled: {label: 'Vaga cancelada ou suspensa', reply: true, status: 'Vaga cancelada ou suspensa', terminal: true},
  withdrawn: {label: 'Desistência', status: 'Retirada', terminal: true},
  offerDeclined: {label: 'Oferta recusada', status: 'Oferta recusada', terminal: true},
  hired: {label: 'Contratação', reply: true, status: 'Contratada', terminal: true},
  reopened: {label: 'Processo reaberto', status: 'Aplicada'}
};

export const REPORT_COUNTS = [
  ['confirmations', 'Confirmação de recebimento'], ['information', 'Pedido de informações'],
  ['advances', 'Avanço'], ['interviews', 'Entrevista realizada'], ['challenges', 'Desafio entregue'],
  ['offers', 'Oferta recebida'], ['hires', 'Contratação'], ['rejections', 'Rejeição'],
  ['cancelled', 'Vaga cancelada ou suspensa'], ['withdrawn', 'Desistência'],
  ['offerDeclined', 'Oferta recusada'], ['unspecified', 'Retorno sem detalhe'],
  ['waiting', 'Aguardando primeiro retorno'], ['overdue', 'Sem retorno após o prazo']
];

const TERMINAL_STATUSES = new Set([
  'Descartada', ...Object.values(EVENT_TYPES).filter(type => type.terminal).map(type => type.status)
].map(status => status.toLocaleLowerCase('pt-BR')));
const DAY = 86_400_000;

export function isProcessClosed(status) {
  return TERMINAL_STATUSES.has(String(status || '').trim().toLocaleLowerCase('pt-BR'));
}

function validDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return '';
  const date = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(+date) && date.toISOString().slice(0, 10) === value ? value : '';
}

export function processStageLabel(stage) {
  if (stage === 'Aplicada') return 'Antes de avançar';
  return stage || 'Etapa não informada';
}

export function processEvents(record) {
  return (Array.isArray(record?.processHistory) ? record.processHistory : [])
    .filter(event => typeof event?.id === 'string' && event.id && Object.hasOwn(EVENT_TYPES, event.type) && validDate(event.date))
    .sort((a, b) => a.date.localeCompare(b.date) || String(a.recordedAt || '').localeCompare(String(b.recordedAt || '')) || a.id.localeCompare(b.id));
}

function baselineFor(record) {
  return record.processBaseline || {
    status: record.status,
    response: record.response,
    responseDate: record.responseDate
  };
}

function eventStage(event) {
  if (event.type === 'advance' || event.type === 'interview') return event.stage;
  if (event.type === 'challenge') return 'Desafio técnico';
  return '';
}

export function stageAt(record, date, excludeId) {
  const base = baselineFor(record);
  let stage = REJECTION_STAGES.includes(base.status) ? base.status
    : base.status === 'Confirmação recebida' ? 'Aplicada' : '';
  if (base.responseDate && base.responseDate > date) stage = 'Aplicada';
  for (const event of processEvents(record)) {
    if (event.date > date || event.id === excludeId) continue;
    if (event.type === 'reopened') stage = 'Aplicada';
    else if (eventStage(event)) stage = eventStage(event);
  }
  return stage;
}

function replayProcess(record) {
  const base = baselineFor(record);
  let status = base.status || 'Aplicada';
  let response = base.response === 'Não se aplica' || !base.response ? 'Aguardando' : base.response;
  let responseDate = validDate(base.responseDate);
  let lastInteraction = record.lastInteraction || record.dateApplied || '';
  for (const event of processEvents(record)) {
    const definition = EVENT_TYPES[event.type];
    const nextStatus = eventStage(event) || definition.status;
    if (event.date > lastInteraction) lastInteraction = event.date;
    if (event.type === 'reopened') {
      status = 'Aplicada';
      response = 'Aguardando';
    } else if (definition.terminal || !isProcessClosed(status)) {
      if (event.type === 'confirmation') {
        if (status === 'Aplicada' || status === 'Sem resposta') status = nextStatus;
      } else if (nextStatus) {
        status = nextStatus;
      } else if (definition.reply && status === 'Sem resposta') {
        status = 'Aplicada';
      }
      if (definition.reply) response = event.type === 'rejected' || event.type === 'cancelled'
        ? 'Resposta negativa' : 'Resposta positiva';
    }
    if (definition.reply && (!responseDate || event.date < responseDate)) responseDate = event.date;
  }
  return {...record, status, response, responseDate, lastInteraction};
}

export function recordProcessEvent(record, draft, {today, id, timestamp}) {
  const type = draft.type;
  const date = validDate(draft.date);
  if (!Object.hasOwn(EVENT_TYPES, type)) return {error: 'Escolha o tipo de retorno.', field: 'eventType'};
  if (!isApplication(record)) return {error: 'Registre o envio da candidatura primeiro.', field: 'dateApplied'};
  if (!date || date > today || (validDate(record.dateApplied) && date < record.dateApplied)) {
    return {error: 'Informe uma data entre o envio da candidatura e hoje.', field: 'eventDate'};
  }
  if ((type === 'advance' && !PROCESS_STAGES.includes(draft.stage)) || (type === 'interview' && !INTERVIEW_STAGES.includes(draft.stage))) {
    return {error: 'Escolha a etapa.', field: 'eventStage'};
  }
  const previous = processEvents(record);
  const existing = draft.id ? previous.find(event => event.id === draft.id) : null;
  if (draft.id && !existing) return {error: 'Este retorno foi alterado. Reabra a vaga para tentar novamente.'};
  const event = {id: existing?.id || id, type, date, recordedAt: existing?.recordedAt || timestamp, updatedAt: timestamp};
  if (type === 'advance' || type === 'interview') event.stage = draft.stage;
  if (type === 'rejected') {
    const stage = draft.stage || stageAt(record, date, existing?.id);
    if (REJECTION_STAGES.includes(stage)) event.stage = stage;
    if (REJECTION_REASONS.includes(draft.reason)) event.reason = draft.reason;
  }
  const note = String(draft.note || '').trim().slice(0, 500);
  if (note) event.note = note;
  return {record: replayProcess({
    ...record,
    processBaseline: baselineFor(record),
    processHistory: [...previous.filter(item => item.id !== event.id), event]
  })};
}

/* Retain returns entered on two devices even when other fields use last-write-wins. */
export function mergeProcessHistory(record, previous) {
  if (!previous) return record;
  const incoming = processEvents(record);
  const byId = new Map(incoming.map(event => [event.id, event]));
  let changed = false;
  for (const event of processEvents(previous)) {
    const current = byId.get(event.id);
    if (current && (current.updatedAt || '') >= (event.updatedAt || '')) continue;
    byId.set(event.id, event);
    changed = true;
  }
  if (!changed) return record;
  return replayProcess({
    ...record,
    processBaseline: record.processBaseline || baselineFor(previous),
    processHistory: [...byId.values()]
  });
}

export function resultFacts(record, today) {
  const base = baselineFor(record);
  const events = processEvents(record);
  const types = new Set(events.map(event => event.type));
  const stages = new Set([base.status, ...events.map(event => event.type === 'rejected' ? event.stage : eventStage(event))]);
  const offers = stages.has('Oferta recebida') || types.has('offerDeclined') || base.status === 'Oferta recusada';
  if (offers) stages.add('Oferta recebida');
  const hires = types.has('hired') || base.status === 'Contratada';
  const advances = PROCESS_STAGES.some(stage => stages.has(stage)) || offers || hires;
  const rejections = types.has('rejected') || base.status === 'Rejeitada' || base.response === 'Resposta negativa';
  const cancelled = types.has('cancelled') || base.status === 'Vaga cancelada ou suspensa';
  const information = types.has('information');
  const unspecified = base.response === 'Resposta positiva' && !PROCESS_STAGES.includes(base.status) && base.status !== 'Contratada';
  const replied = advances || rejections || cancelled || information || unspecified;
  const pending = !replied && !isProcessClosed(record.status);
  const sent = validDate(record.dateApplied);
  const deadline = validDate(record.followupDate) || (sent ? new Date(+new Date(sent) + 7 * DAY).toISOString().slice(0, 10) : '');
  const overdue = pending && (Boolean(deadline && deadline < today) || record.status === 'Sem resposta' || record.response === 'Sem resposta');
  return {
    replied, advances, rejections, cancelled, information, unspecified, offers, hires, overdue, stages,
    waiting: pending && !overdue,
    confirmations: types.has('confirmation') || base.status === 'Confirmação recebida',
    interviews: types.has('interview'),
    challenges: types.has('challenge'),
    withdrawn: types.has('withdrawn') || base.status === 'Retirada',
    offerDeclined: types.has('offerDeclined') || base.status === 'Oferta recusada',
    rejection: events.findLast(event => event.type === 'rejected')
  };
}

function accumulateGroup(groups, label, facts) {
  const group = groups.get(label) || {label, applications: 0, replies: 0, advances: 0};
  group.applications++;
  group.replies += Number(facts.replied);
  group.advances += Number(facts.advances);
  groups.set(label, group);
}

export const UNSPECIFIED_RESUME = 'Versão não informada';

export function resumeVersionLabel(value) {
  const version = String(value || '').trim();
  return !version || version === 'Não enviado' ? UNSPECIFIED_RESUME : version;
}

export function summarizeSearch(records, {today, from = '', to = ''}) {
  const companies = new Set();
  const sources = new Map();
  const resumes = new Map();
  const rejectionGroups = new Map();
  const counts = Object.fromEntries(REPORT_COUNTS.map(([key]) => [key, 0]));
  const stageCounts = Object.fromEntries(PROCESS_STAGES.map(stage => [stage, 0]));
  let applications = 0;
  let replies = 0;
  let withResumeVersion = 0;
  let undated = 0;
  for (const record of records) {
    if (!isApplication(record)) continue;
    const date = validDate(record.dateApplied);
    if (!date) undated++;
    if ((from && (!date || date < from)) || (to && (!date || date > to))) continue;
    applications++;
    const company = String(record.company || '').trim().replace(/\s+/g, ' ').toLocaleLowerCase('pt-BR');
    if (company) companies.add(company);
    const facts = resultFacts(record, today);
    replies += Number(facts.replied);
    for (const [key] of REPORT_COUNTS) counts[key] += Number(facts[key]);
    for (const stage of PROCESS_STAGES) stageCounts[stage] += Number(facts.stages.has(stage));
    if (facts.rejections) {
      const stage = processStageLabel(facts.rejection?.stage);
      const reason = facts.rejection?.reason || 'Motivo não informado';
      const key = JSON.stringify([stage, reason]);
      const group = rejectionGroups.get(key) || {stage, reason, count: 0};
      group.count++;
      rejectionGroups.set(key, group);
    }
    accumulateGroup(sources, String(record.source || '').trim() || 'Origem não informada', facts);
    const version = resumeVersionLabel(record.resumeUsed);
    if (version !== UNSPECIFIED_RESUME) withResumeVersion++;
    accumulateGroup(resumes, version, facts);
  }
  const ranked = groups => [...groups.values()].sort((a, b) => b.applications - a.applications || a.label.localeCompare(b.label, 'pt-BR'));
  return {
    applications, companies: companies.size, sentResumes: applications, withResumeVersion, undated, replies, counts, stageCounts,
    sources: ranked(sources), resumes: ranked(resumes),
    rejections: [...rejectionGroups.values()].sort((a, b) => b.count - a.count || a.stage.localeCompare(b.stage, 'pt-BR'))
  };
}
