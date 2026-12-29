import {validDate} from './job-dates.js?v=23';
import {applicationRecords} from './job-metrics.js?v=52';
import {processEvents, resultFacts} from './job-results.js?v=52';

function searchText(value) {
  return value.trim().normalize('NFD').replace(/\p{Diacritic}/gu, '').toLocaleLowerCase('pt-BR');
}

function matchesHistory(record, facts, history) {
  switch (history) {
    case undefined:
    case '': return true;
    case 'received': return facts.replied || facts.confirmations;
    case 'none': return !facts.replied && !facts.confirmations;
    case 'reopened': return processEvents(record).some(event => event.type === 'reopened');
    default: return facts[history] === true;
  }
}

export function summarizeCompanies(records, filters, today) {
  const applications = applicationRecords(records);
  const groups = new Map();
  const query = searchText(filters.search || '');
  let count = 0;
  let replies = 0;
  for (const record of applications) {
    const name = String(record.company || '').trim().replace(/\s+/g, ' ') || 'Empresa não informada';
    if (!searchText(name).includes(query)) continue;
    if (filters.status && filters.status !== (record.status || 'Aplicada')) continue;
    if (['response', 'source', 'priority'].some(key => filters[key] && filters[key] !== record[key])) continue;
    const sent = validDate(record.dateApplied);
    if (filters.from && (!sent || sent < filters.from)) continue;
    if (filters.to && (!sent || sent > filters.to)) continue;
    const facts = resultFacts(record, today);
    if (!matchesHistory(record, facts, filters.history)) continue;
    if ((filters.stage || filters.reason) && !processEvents(record).some(event =>
      event.type === 'rejected' && (!filters.stage || event.stage === filters.stage)
      && (!filters.reason || event.reason === filters.reason))) continue;

    const key = name.toLocaleLowerCase('pt-BR');
    if (!groups.has(key)) groups.set(key, {name, jobs: []});
    groups.get(key).jobs.push({record, facts});
    count++;
    if (facts.replied || facts.confirmations) replies++;
  }

  const companies = [...groups.values()].sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
  for (const company of companies) {
    company.jobs.sort((a, b) => String(b.record.dateApplied || '').localeCompare(String(a.record.dateApplied || '')));
  }
  return {companies, count, replies, totalApplications: applications.length};
}
