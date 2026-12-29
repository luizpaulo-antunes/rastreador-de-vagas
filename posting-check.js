import {normalizeJobLink, selectJobPosting} from './job-import.js?v=34';

export const postingLabels = {open: 'Inscrições abertas', closed: 'Inscrições encerradas', unknown: 'Não foi possível confirmar'};
const closedLine = /^(?:(?:esta |essa )?vaga (?:foi |está |já está )?(?:encerrada|expirada)|(?:as )?(?:inscrições|candidaturas) (?:estão |foram )?encerradas|não (?:aceita|aceitamos) mais candidaturas|no longer accepting applications|(?:this )?(?:job|position) (?:has been filled|is no longer available|is no longer accepting applications)|applications (?:are )?closed)[.!]?$/i;

function samePage(first, second) {
  const key = value => normalizeJobLink(value).replace(/\/$/, '');
  return key(first) === key(second);
}

export function readerState(data, link, now = Date.now()) {
  if (!data || data.httpStatus >= 400 || (data.url && !samePage(data.url, link))) return 'unknown';
  if (/access denied|page not found|just a moment|sign in|faça login|captcha/i.test(data.title || '')) return 'unknown';
  const template = data.html ? document.createElement('template') : null;
  if (template) template.innerHTML = data.html;
  const page = template?.content;
  const scripts = Array.from(page?.querySelectorAll('script[type="application/ld+json" i]') || []).map(node => node.textContent);
  const posting = selectJobPosting(scripts, link);
  if (posting?.url && !samePage(new URL(posting.url, link).href, link)) return 'unknown';
  const expiry = posting?.validThrough;
  // A date without a timezone remains valid throughout that calendar day.
  const deadline = /^\d{4}-\d{2}-\d{2}$/.test(expiry) ? Date.parse(expiry + 'T23:59:59-12:00') : Date.parse(expiry);
  if (Number.isFinite(deadline) && deadline < now) return 'closed';
  const intro = [data.title, ...String(data.content || '').split('\n').slice(0, 30)];
  if (intro.some(line => closedLine.test(String(line || '').replace(/^\s*[#*]+\s*/, '').trim()))) return 'closed';
  const apply = Array.from(page?.querySelectorAll('a[href],button:not([disabled])') || []).some(el =>
    !el.closest('[hidden],[aria-disabled="true"]') && /^(apply now|apply for this (?:job|position)|candidatar-se|candidate-se|candidatar-me)$/i.test(el.textContent.trim()));
  return posting && apply ? 'open' : 'unknown';
}

export async function checkPosting(value, {signal, fetchPage = fetch} = {}) {
  try {
    const link = normalizeJobLink(value);
    const url = new URL(link);
    const tenant = url.hostname.match(/^([a-z0-9-]+)\.inhire\.app$/)?.[1];
    const id = url.pathname.match(/^\/vagas\/([a-f0-9-]{36})(?:\/|$)/i)?.[1];
    const greenhouse = /^(?:boards|job-boards)\.greenhouse\.io$/.test(url.hostname)
      && url.pathname.match(/^\/([a-zA-Z0-9_-]+)\/jobs\/(\d+)\/?$/);
    const lever = url.hostname === 'jobs.lever.co' && url.pathname.match(/^\/([a-zA-Z0-9_-]+)\/([a-f0-9-]{36})(?:\/apply)?\/?$/i);
    const native = (tenant && id) || greenhouse || lever;
    let endpoint = 'https://r.jina.ai/' + link;
    if (tenant && id) endpoint = 'https://api.inhire.app/job-posts/public/pages/' + id;
    if (greenhouse) endpoint = `https://boards-api.greenhouse.io/v1/boards/${greenhouse[1]}/jobs/${greenhouse[2]}`;
    if (lever) endpoint = `https://api.lever.co/v0/postings/${lever[1]}/${lever[2]}?mode=json`;
    const response = await fetchPage(endpoint, {
      credentials: 'omit', referrerPolicy: 'no-referrer', cache: 'no-store',
      signal: AbortSignal.any([AbortSignal.timeout(15000), ...(signal ? [signal] : [])]),
      headers: tenant && id ? {'X-Tenant': tenant} : native ? {} : {Accept: 'application/json', 'X-Respond-With': 'html+content', 'X-No-Cache': 'true'}
    });
    if (lever && response.status === 404 && !response.redirected) {
      const error = await response.json();
      return error?.ok === false && error.error === 'Document not found' ? 'closed' : 'unknown';
    }
    if (!response.ok) return 'unknown';
    const json = await response.json();
    if (!native) return readerState(json.data, link);
    if (greenhouse) return String(json.id) === greenhouse[2] && json.absolute_url && json.title ? 'open' : 'unknown';
    if (lever) return json.id === lever[2] && json.applyUrl && json.text ? 'open' : 'unknown';
    if (json.jobId !== id) return 'unknown';
    if (json.status === 'published') return 'open';
    return ['closed', 'expired', 'archived', 'unpublished'].includes(json.status) ? 'closed' : 'unknown';
  } catch (error) {
    if (signal?.aborted) throw error;
    return 'unknown';
  }
}

function closeable(record) {
  return ['Vaga salva', 'Avaliando', 'Para aplicar', 'Aplicada', 'Confirmação recebida', 'Triagem',
    'Entrevista RH', 'Entrevista técnica', 'Desafio técnico', 'Entrevista final', 'Oferta recebida', 'Sem resposta'].includes(record.status);
}

export function reconcilePostingClosure(record) {
  const check = record.postingCheck;
  if (check?.state !== 'closed' || check.link !== record.jobLink || !closeable(record)) return record;
  if (record.postingHistory?.some(entry => entry.link === check.link && entry.at === check.at && entry.to === 'Vaga encerrada')) return record;
  return {...applyPostingCheck(record, 'closed', check.at), updatedAt: new Date().toISOString()};
}

export function applyPostingCheck(record, state, at) {
  const changed = state === 'closed' && closeable(record);
  const history = record.postingHistory || [];
  const previous = history.at(-1);
  const append = state !== 'unknown' && (previous?.state !== state || previous.link !== record.jobLink || changed);
  const entries = changed && previous && previous.link === record.jobLink && previous.at === at && previous.state === state && !previous.to
    ? history.slice(0, -1) : history;
  return {...record, updatedAt: at, postingCheck: {state, at, link: record.jobLink},
    postingHistory: append ? [...entries, {state, at, link: record.jobLink, ...(changed ? {from: record.status, to: 'Vaga encerrada'} : {})}] : history,
    ...(changed ? {status: 'Vaga encerrada', nextAction: '', followupDate: ''} : {})};
}
