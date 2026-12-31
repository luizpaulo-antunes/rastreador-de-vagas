const norm = text => String(text || '').normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().trim();
const qa = /\b(?:qa|sdet|quality assurance|quality engineer(?:ing)?|quality analyst|software test(?:ing)?|test (?:automation|engineer|lead|analyst)|analista de (?:qualidade|testes)|engenheir[oa] de (?:qualidade|testes)|automacao de testes)\b/;
const senior = /\b(?:senior|sr|lead|staff|principal|especialista|lider)\b/;
const lower = /\b(?:junior|jr|pleno|pl|mid[- ]?level|entry[- ]?level|trainee|estagi\w*)\b/;
const brazil = /\b(?:brasil|brazil|br|joao pessoa)\b/;
const official = /(?:^|\.)(?:gupy\.io|gupy\.com\.br|quickin\.io|inhire\.app|greenhouse\.io|ashbyhq\.com|lever\.co|smartrecruiters\.com|workable\.com|recrutei\.com\.br|solides\.com\.br|applytojob\.com|myworkdayjobs\.com)$/;
export function usesSeniorQaCriteria(profile) {
  return profile?.sources?.some(source => source.kind === 'curated' && source.profile?.searchPreset === 'senior-qa-br') || false;
}

function salaryCheck(lines, job) {
  const explicit = job.salary && [job.currency, job.salary].filter(Boolean).join(' ');
  const line = explicit || lines.find(s => /\b(?:salario|remuneracao|salary|compensation|pay range|faixa salarial)\b/.test(norm(s)) && /\d/.test(s))
    || lines.find(s => /(?:R\$|BRL|USD|EUR)\s*\d/i.test(s) && !/beneficio|auxilio|vale[- ]|bonus|alimentacao|refeicao/i.test(norm(s)));
  if (!line) return ['ok', 'A negociar · salário não divulgado'];
  if (!/R\$|\bBRL\b|reais/i.test(line) || /USD|EUR|por hora|\bhour\b|\bweek\b|\bday\b|\/h\b|hora trabalhada/i.test(line)) return ['review', line];
  const amounts = [...line.matchAll(/(\d+(?:\.\d{3})*(?:,\d+)?)\s*(mil\b|k\b)?/gi)].map(m => Number(m[1].replaceAll('.', '').replace(',', '.')) * (m[2] ? 1000 : 1));
  if (amounts.length === 2 && amounts[0] < 100 && amounts[1] >= 1000 && /(?:mil|k)\b/i.test(line)) amounts[0] *= 1000;
  if (!amounts.length || amounts.some(n=>n<=0) || amounts.length>2) return ['review', line];
  const divisor = /anual|por ano|ao ano|annual|year/i.test(line) ? 12 : 1;
  const floor = /\bate\b|up to/.test(norm(line)) && amounts.length===1 ? 0 : Math.min(...amounts)/divisor;
  const ceil = /a partir de|starting at/.test(norm(line)) && amounts.length===1 ? Infinity : Math.max(...amounts)/divisor;
  return [floor<=13000 && ceil>=10000 ? 'ok' : 'excluded', line];
}

// Evidence is taken from the listing. Missing evidence stays reviewable.
export function evaluateSeniorQa(job, mode) {
  const lines = String(job.description || '').split(/[\r\n]+|(?<=[.!?])\s+(?=[A-ZÀ-Ú])/).map(s=>s.trim()).filter(Boolean);
  const find = re => lines.find(line=>re.test(norm(line))) || '';
  const title = norm(job.title);
  const level = senior.test(title) ? job.title : find(/^(?:senioridade|nivel (?:da vaga|de atuacao)|seniority)\s*[:–-].*\b(?:senior|lead|staff|principal|especialista)\b/);
  const location = String(job.location || '');
  const hiring = find(/(?:residir|residente|residentes|contratacao|remot[oa]|remote|based|candidates|residencia|localizacao|location|anywhere|todo o territorio).{0,55}\b(?:brasil|brazil|joao pessoa)\b|\b(?:brasil|brazil)\b.{0,16}\b(?:remote|remoto)\b/);
  const restrictions = [location, ...lines];
  const restricted = restrictions.find(text => /(?:exceto|except|excluding|excluindo)\s+(?:o\s+)?(?:brasil|brazil|paraiba)|(?:must (?:reside|be based|live)|precisa residir|obrigatorio residir|residencia obrigatoria|residir obrigatoriamente) (?:in|em|no|na) (?!qualquer|brasil\b|brazil\b|joao pessoa\b|paraiba\b|territorio nacional)\w+/.test(norm(text)));
  const office = find(/(?:modelo|modalidade|trabalho|regime|atuacao)\s*[:–-]?\s*(?:hibrid[oa]|presencial)|(?:presenca|comparecimento) (?:no escritorio )?obrigatori[oa]/);
  const foreign = find(/empresa (?:estrangeira|internacional)|international (?:contract|contractor)|international b2b/);
  const contractLines = [job.contract, ...lines].filter(Boolean);
  const contract = contractLines.find(value => {
    const text = norm(value);
    if (/sem (?:clt|pj)|nao (?:aceita|contrata)|no b2b/.test(text)) return false;
    if (/\b(?:pj|cnpj)\b/.test(text) || (!foreign && /\bclt\b/.test(text))) return true;
    return /^(?:b2b|business.to.business)$|(?:contract|contrato|contratacao|regime|model|hire|hiring|engagement).{0,30}\bb2b\b|\bb2b (?:contract|engagement)/.test(text);
  });
  let host = '';
  try { host = new URL(job.link).hostname.toLowerCase(); } catch { /* Unverified destination. */ }
  const domain = host.replace(/^(?:www|jobs|careers|carreiras|vagas)\./, '');
  const name = norm(job.company).replace(/[^a-z0-9]/g,'');
  const companyDomain = name.length >= 3 && domain.split('.')[0] === name;
  const indirect = /(?:^|\.)(?:linkedin\.com|indeed\.com|jobicy\.com|glassdoor\.com(?:\.br)?|upwork\.com|freelancer\.com|workana\.com)$/.test(host);
  const direct = official.test(host) || (!indirect && (job.directEmployerSource === true || companyDomain));
  const channelBlocked = /(?:^|\.)(upwork\.com|freelancer\.com|workana\.com)$/.test(host);
  const localOnly = location && !hiring && brazil.test(norm(location)) &&
    !/^(?:br|brasil|brazil|remot[oea]|anywhere|fully|100%|home office|joao pessoa|paraiba|pb|[\s,·()|/–-])+$/i.test(norm(location));
  const region = restricted ? 'excluded' : (!localOnly && (brazil.test(norm(location)) || hiring)) ? 'ok' : 'review';
  const remoteEvidence=[job.workplace,location,job.title,...lines].find(s=>/remot[oea]|home office|teletrabalho/i.test(s||''));
  const criteria = [
    ['Cargo e nível', !qa.test(title) ? (title?'excluded':'review') : lower.test(title) ? 'excluded' : level ? 'ok':'review', level || job.title],
    ['Modalidade', office||mode==='onsite'?'excluded':mode==='remote'?'ok':'review', office || remoteEvidence || job.workplace],
    ['Local de contratação', region, restricted||hiring||location],
    ['Contrato', contract?'ok':'review', contract],
    ['Canal direto', channelBlocked?'excluded':direct&&!job.applicationDestinationUnknown?'ok':'review',host],
    ['Remuneração', ...salaryCheck(lines,job)]
  ].map(([label,state,evidence])=>({label,state,evidence:String(evidence||'Sem confirmação no anúncio')}));
  const state = criteria.some(c=>c.state==='excluded')?'excluded':criteria.some(c=>c.state==='review')?'review':'eligible';
  return {state,criteria};
}
