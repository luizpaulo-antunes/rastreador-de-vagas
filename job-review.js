import {validDate} from './job-dates.js?v=23';

const reviewStatuses = new Set(['A confirmar', 'Para aplicar', 'Descartada']);
export const answerLabels = {ok: 'Atende', excluded: 'Incompatível', review: 'Ainda a confirmar'};

// UUID v5 in the account namespace makes simultaneous discoveries of the same link idempotent.
export async function reviewJobId(userId, postingKey) {
  const namespace = Uint8Array.from(userId.replaceAll('-', '').match(/../g), pair => parseInt(pair, 16));
  const name = new TextEncoder().encode('posting-review:' + postingKey);
  const input = new Uint8Array(16 + name.length);
  input.set(namespace);
  input.set(name, 16);
  const bytes = new Uint8Array(await crypto.subtle.digest('SHA-1', input)).slice(0, 16);
  bytes[6] = (bytes[6] & 15) | 80;
  bytes[8] = (bytes[8] & 63) | 128;
  const hex = [...bytes].map(byte => byte.toString(16).padStart(2, '0')).join('');
  return [hex.slice(0,8), hex.slice(8,12), hex.slice(12,16), hex.slice(16,20), hex.slice(20)].join('-');
}

export function reviewCriteria(record) {
  const answers = new Map();
  for (const event of record.reviewHistory || []) {
    for (const answer of event.answers) answers.set(answer.label, {state: answer.state, evidence: event.response});
  }
  return record.postingEligibility.criteria.map(c => ({...c, ...answers.get(c.label)}));
}

export function reviewedEligibility(record) {
  const criteria = reviewCriteria(record);
  const state = criteria.some(c => c.state === 'excluded') ? 'excluded' :
    criteria.some(c => c.state === 'review') ? 'review' : 'eligible';
  return {criteria, state};
}

function replay(record) {
  if (!reviewStatuses.has(record.status) || record.dateApplied) return record;
  const criteria = reviewCriteria(record);
  const pending = criteria.filter(c => c.state === 'review').map(c => c.label);
  let status = 'Para aplicar';
  let nextAction = 'Preparar e enviar candidatura';
  if (criteria.some(c => c.state === 'excluded')) {
    status = 'Descartada';
    nextAction = '';
  } else if (pending.length) {
    status = 'A confirmar';
    nextAction = 'Confirmar ' + pending.join(' e ').toLocaleLowerCase('pt-BR');
  }
  return status === record.status && nextAction === record.nextAction ? record : {...record, status, nextAction};
}

export function startReview(record) {
  if (record.postingEligibility?.state !== 'review') throw Error('A vaga não possui critérios pendentes.');
  return replay({...record, reviewHistory: [], status: 'A confirmar'});
}

function chronological(events) {
  return events.sort((a,b) => a.date.localeCompare(b.date) || a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id));
}

export function registerReview(record, {date, source, response, answers}, {id, now, today}) {
  if (!Array.isArray(record?.reviewHistory) || !reviewStatuses.has(record.status) || record.dateApplied) throw Error('Esta vaga já saiu da triagem.');
  if (!validDate(date) || date > today) throw Error('Informe uma data válida até hoje.');
  if (!source?.trim() || !response?.trim()) throw Error('Informe a fonte e a resposta recebida.');
  const criteria = record.postingEligibility.criteria;
  if (!answers?.length || answers.some(a => !Object.hasOwn(answerLabels, a.state) || !criteria.some(c => c.label === a.label))) {
    throw Error('Escolha o resultado de pelo menos um critério.');
  }
  if (record.reviewHistory.some(event => event.id === id)) return record;
  const event = {id, createdAt: now, date, source: source.trim(), response: response.trim(), answers};
  return replay({...record, updatedAt: now, reviewHistory: chronological([...record.reviewHistory, event])});
}

export function mergeReviewHistory(record, previous) {
  if (!Array.isArray(previous?.reviewHistory)) return record;
  const history = record.reviewHistory || [];
  const ids = new Set(history.map(event => event.id));
  const extra = previous.reviewHistory.filter(event => !ids.has(event.id));
  // A delayed pre-application write must not reopen an already closed or submitted job.
  const advanced = reviewStatuses.has(record.status) && (!reviewStatuses.has(previous.status) || previous.dateApplied);
  if (!extra.length && !advanced && Array.isArray(record.reviewHistory)) return record;
  const base = advanced ? {...record, ...previous} : record;
  return replay({...base, postingEligibility: previous.postingEligibility, reviewHistory: chronological([...history, ...extra])});
}
