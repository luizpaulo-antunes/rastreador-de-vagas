import {validDate} from './job-dates.js?v=23';

const APPLICATION_STATUSES = new Set([
  'Aplicada',
  'Confirmação recebida',
  'Triagem',
  'Entrevista RH',
  'Entrevista técnica',
  'Desafio técnico',
  'Entrevista final',
  'Oferta recebida',
  'Contratada',
  'Rejeitada',
  'Vaga cancelada ou suspensa',
  'Oferta recusada',
  'Sem resposta',
  'Retirada'
]);

export function hasApplicationStatus(status) {
  return APPLICATION_STATUSES.has(String(status || '').trim());
}

export function isPreparingStatus(status) {
  return ['Vaga salva', 'Avaliando', 'A confirmar', 'Para aplicar', 'Descartada'].includes(status);
}

export function isApplication(record) {
  // Legacy saved or discarded jobs can carry an actual submission date.
  if (record?.status === 'Para aplicar') return false;
  if (record?.status === 'Vaga encerrada' && record.postingHistory?.some(entry => hasApplicationStatus(entry.from))) return true;
  return hasApplicationStatus(record?.status) || Boolean(validDate(record?.dateApplied));
}

export function applicationRecords(records = []) {
  return records.filter(isApplication);
}

export function trackedRecords(records = []) {
  return records.filter(record => record && typeof record === 'object' && !Array.isArray(record));
}

export function ensureApplicationDate(record, today) {
  if (!record || validDate(record.dateApplied) || !hasApplicationStatus(record.status)) return record;
  return {...record, dateApplied: today};
}

export function applicationFormDefaults(today, followupDate) {
  return {
    status: 'Aplicada',
    response: 'Aguardando',
    dateApplied: today,
    lastInteraction: today,
    followupDate,
    nextAction: 'Acompanhar retorno e fazer follow-up'
  };
}

export function savedJobFormDefaults() {
  return {
    status: 'Para aplicar',
    response: 'Não se aplica',
    dateApplied: '',
    lastInteraction: '',
    followupDate: '',
    nextAction: 'Preparar e enviar candidatura'
  };
}

export function hasPriorSubmission(previous, status) {
  return previous?.status === status && isApplication(previous) && Boolean(validDate(previous.dateApplied));
}

export function applicationFormRecord(record, previous, {today, followupDate}) {
  const historicalSubmission = hasPriorSubmission(previous, record.status) && validDate(record.dateApplied);
  if (isPreparingStatus(record.status) && !historicalSubmission) {
    const saved = {
      ...record,
      ...savedJobFormDefaults(),
      responseDate: '',
      status: record.status,
      nextAction: record.nextAction
    };
    delete saved.processBaseline;
    if (!saved.nextAction || saved.nextAction === 'Acompanhar retorno e fazer follow-up') {
      saved.nextAction = saved.status === 'Descartada' ? '' : 'Preparar e enviar candidatura';
    }
    return saved;
  }
  const newlyApplied = !isApplication(previous);
  const applied = newlyApplied ? {...ensureApplicationDate(record, today)} : {...record};
  if (newlyApplied && applied.status === 'Aplicada' && (!applied.nextAction || applied.nextAction === 'Preparar e enviar candidatura')) {
    applied.nextAction = 'Acompanhar retorno e fazer follow-up';
  }
  if (applied.dateApplied && (!applied.response || applied.response === 'Não se aplica')) applied.response = 'Aguardando';
  if (applied.dateApplied && !applied.lastInteraction) applied.lastInteraction = applied.dateApplied;
  if (applied.dateApplied && applied.response === 'Aguardando' && !applied.followupDate && newlyApplied) {
    applied.followupDate = followupDate;
  }
  return applied;
}

export function fitPercentage(value) {
  if (typeof value !== 'number' && (typeof value !== 'string' || !value.trim())) return null;
  const score = Number(value);
  return Number.isFinite(score) && score >= 0 && score <= 100 ? score : null;
}
