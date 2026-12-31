import {normalizeJobLink, selectJobPosting} from './job-import.js?v=64';
import {hasApplicationStatus, isApplication} from './job-metrics.js?v=63';
import {validDate} from './job-dates.js?v=23';
import {processEvents} from './job-results.js?v=63';

export const postingLabels = {open: 'Inscrições abertas', closed: 'Inscrições encerradas', unknown: 'Não foi possível confirmar'};
export const postingReasons = {
  invalid: 'Link inválido', blocked: 'Acesso restrito', limited: 'Limite de consultas',
  timeout: 'Tempo de consulta esgotado', unavailable: 'Falha de acesso ao portal',
  different: 'Outro anúncio ou página de destino', evidence: 'Sem indicação suficiente de abertura ou encerramento'
};
const unknown = reason => ({state: 'unknown', reason});
const closedLine = /^(?:(?:esta |essa )?vaga (?:foi |está |já está )?(?:encerrada|expirada)|(?:as )?(?:inscrições|candidaturas) (?:estão |foram )?encerradas|não (?:aceita|aceitamos|está aceitando) mais candidaturas|no longer accepting applications|(?:this )?(?:job|position) (?:has been filled|is no longer available|is no longer accepting applications)|applications (?:are )?closed)[.!]?$/i;

function hasSubmission(record) {
  return isApplication(record) || Boolean(validDate(record?.dateApplied)) || hasApplicationStatus(record?.processBaseline?.status)
    || record?.postingHistory?.some(entry => hasApplicationStatus(entry?.from)) || processEvents(record).length > 0;
}

export function canCheckPosting(record) {
  return ['Vaga salva', 'Avaliando', 'A confirmar', 'Para aplicar'].includes(record?.status) && !hasSubmission(record);
}

export function isClosedUnappliedPosting(record) {
  return record?.postingCheck?.state === 'closed' && record.postingCheck.link === record.jobLink
    && (canCheckPosting(record) || (record.status === 'Vaga encerrada' && !hasSubmission(record)));
}

function pageKey(value) {
  const url = new URL(normalizeJobLink(value));
  if (/(^|\.)linkedin\.com$/.test(url.hostname)) {
    const job = url.pathname.match(/^\/jobs\/view\/(?:[^/]+-)?(\d+)\/?$/);
    if (job) return 'linkedin:' + job[1];
  }
  return url.href.replace(/\/$/, '');
}

function httpProblem(status) {
  if (status === 429) return 'limited';
  if ([401, 403, 999].includes(status)) return 'blocked';
  return 'unavailable';
}

function readerResult(data, link, now = Date.now()) {
  if (!data) return unknown('evidence');
  if (data.httpStatus >= 400) return unknown(httpProblem(Number(data.httpStatus)));
  if (data.url && pageKey(data.url) !== pageKey(link)) return unknown('different');
  if (/access denied|just a moment|sign in|faça login|captcha/i.test(data.title || '')) return unknown('blocked');
  if (/page not found|página não encontrada/i.test(data.title || '')) return unknown('unavailable');
  const template = data.html ? document.createElement('template') : null;
  if (template) template.innerHTML = data.html;
  const page = template?.content;
  const scripts = Array.from(page?.querySelectorAll('script[type="application/ld+json" i]') || []).map(node => node.textContent);
  const posting = selectJobPosting(scripts, link);
  if (posting?.url && pageKey(new URL(posting.url, link).href) !== pageKey(link)) return unknown('different');
  const expiry = posting?.validThrough;
  // A date without a timezone remains valid throughout that calendar day.
  const deadline = /^\d{4}-\d{2}-\d{2}$/.test(expiry) ? Date.parse(expiry + 'T23:59:59-12:00') : Date.parse(expiry);
  if (Number.isFinite(deadline) && deadline < now) return {state: 'closed'};
  const intro = [data.title, ...String(data.content || '').split('\n').slice(0, 30)];
  if (intro.some(line => closedLine.test(String(line || '').trim().replace(/^[#*\s]+|[*\s]+$/g, '')))) return {state: 'closed'};
  const url = new URL(link);
  if (url.hostname === 'www.getonbrd.com' && /^\/jobs\/[^/]+\/[^/]+\/?$/.test(url.pathname)) {
    const header = page?.querySelector('main article header');
    const closed = Array.from(header?.querySelectorAll('p') || []).some(p =>
      !p.closest('[hidden],[aria-hidden="true"]') && /^Closed job\.\s*No longer accepting applications\.$/i.test(p.textContent.trim()));
    if (closed) return {state: 'closed'};
  }
  const pandape = url.hostname.endsWith('.pandape.infojobs.com.br') && url.pathname.match(/^\/Detail\/(\d+)\/?$/i);
  if (posting && pandape) {
    const applyLink = page?.querySelector(`a[href="/Apply/${pandape[1]}"]`);
    if (applyLink && !applyLink.closest('[hidden],[aria-hidden="true"],[aria-disabled="true"]')) return {state: 'open'};
  }
  const apply = Array.from(page?.querySelectorAll('a[href],button:not([disabled])') || []).some(el =>
    !el.closest('[hidden],[aria-hidden="true"],[aria-disabled="true"]') && /^(apply|apply now|easy apply|apply for this (?:job|position)|candidatura simplificada|candidatar-se(?: à vaga)?|candidate-se|candidatar-me|inscreva-se)$/i.test(el.textContent.trim()));
  return posting && apply ? {state: 'open'} : unknown('evidence');
}

export function readerState(data, link, now) {
  return readerResult(data, link, now).state;
}

function postingSource(link) {
  const url = new URL(link);
  const tenant = url.hostname.match(/^([a-z0-9-]+)\.inhire\.app$/)?.[1];
  const id = url.pathname.match(/^\/vagas\/([a-f0-9-]{36})(?:\/|$)/i)?.[1];
  if (tenant && id) return {
    url: 'https://api.inhire.app/job-posts/public/pages/' + id, headers: {'X-Tenant': tenant},
    removed: error => error?.message === 'Job page not found',
    read(job) {
      if (job.jobId !== id) return unknown('different');
      if (job.status === 'published') return {state: 'open'};
      return ['closed', 'expired', 'archived', 'unpublished'].includes(job.status) ? {state: 'closed'} : unknown('evidence');
    }
  };
  const greenhouse = /^(?:boards|job-boards)\.greenhouse\.io$/.test(url.hostname)
    && url.pathname.match(/^\/([a-zA-Z0-9_-]+)\/jobs\/(\d+)\/?$/);
  if (greenhouse) return {
    url: `https://boards-api.greenhouse.io/v1/boards/${greenhouse[1]}/jobs/${greenhouse[2]}`,
    read: job => String(job.id) === greenhouse[2] && job.absolute_url && job.title ? {state: 'open'} : unknown('evidence')
  };
  const lever = url.hostname === 'jobs.lever.co' && url.pathname.match(/^\/([a-zA-Z0-9_-]+)\/([a-f0-9-]{36})(?:\/apply)?\/?$/i);
  if (lever) return {
    url: `https://api.lever.co/v0/postings/${lever[1]}/${lever[2]}?mode=json`,
    removed: error => error?.ok === false && error.error === 'Document not found',
    read: job => job.id === lever[2] && job.applyUrl && job.text ? {state: 'open'} : unknown('evidence')
  };
  const smart = url.hostname === 'jobs.smartrecruiters.com' && url.pathname.match(/^\/([\w-]+)\/(\d+)(?:-[^/]*)?\/?$/);
  if (smart) return {
    url: `https://api.smartrecruiters.com/v1/companies/${smart[1]}/postings/${smart[2]}`,
    read(job) {
      if (String(job.id) !== smart[2] || job.company?.identifier?.toLowerCase() !== smart[1].toLowerCase()) return unknown('different');
      if (job.active === false) return {state: 'closed'};
      return job.active === true && job.applyUrl ? {state: 'open'} : unknown('evidence');
    }
  };
  const workable = url.hostname === 'apply.workable.com' && url.pathname.match(/^\/([\w-]+)\/j\/([a-z0-9]+)(?:\/apply)?\/?$/i);
  if (workable) return {
    url: 'https://apply.workable.com/api/v1/widget/accounts/' + workable[1],
    read: data => data.jobs?.some(job => job.shortcode === workable[2] && job.application_url && job.title)
      ? {state: 'open'} : unknown('evidence')
  };
  const ashby = url.hostname === 'jobs.ashbyhq.com' && url.pathname.match(/^\/([\w-]+)\/([a-f0-9-]{36})(?:\/application)?\/?$/i);
  if (ashby) return {
    url: 'https://api.ashbyhq.com/posting-api/job-board/' + ashby[1],
    read: data => data.jobs?.some(job => job.isListed !== false && job.applyUrl &&
      job.jobUrl?.replace(/\/$/, '') === `https://jobs.ashbyhq.com/${ashby[1]}/${ashby[2]}`) ? {state: 'open'} : unknown('evidence')
  };
  return {url: 'https://r.jina.ai/' + link, headers: {Accept: 'application/json', 'X-Respond-With': 'html+content', 'X-No-Cache': 'true'},
    read: json => readerResult(json.data, link)};
}

export async function checkPostingDetail(value, {signal, fetchPage = fetch} = {}) {
  let link;
  try { link = normalizeJobLink(value); } catch { return unknown('invalid'); }
  const source = postingSource(link);
  try {
    const response = await fetchPage(source.url, {
      credentials: 'omit', referrerPolicy: 'no-referrer', cache: 'no-store', headers: source.headers,
      signal: AbortSignal.any([AbortSignal.timeout(25000), ...(signal ? [signal] : [])])
    });
    if (response.status === 404 && !response.redirected && source.removed && source.removed(await response.json())) return {state: 'closed'};
    if (!response.ok) return unknown(httpProblem(response.status));
    return source.read(await response.json());
  } catch (error) {
    if (signal?.aborted) throw error;
    return unknown(error.name === 'TimeoutError' ? 'timeout' : error instanceof TypeError ? 'unavailable' : 'evidence');
  }
}

export async function checkPosting(value, options) {
  return (await checkPostingDetail(value, options)).state;
}

export function reconcilePostingClosure(record) {
  const check = record.postingCheck;
  if (check?.state !== 'closed' || check.link !== record.jobLink || !canCheckPosting(record)) return record;
  if (record.postingHistory?.some(entry => entry.link === check.link && entry.at === check.at && entry.to === 'Vaga encerrada')) return record;
  return {...applyPostingCheck(record, 'closed', check.at), updatedAt: new Date().toISOString()};
}

export function applyPostingCheck(record, state, at, reason) {
  if (!canCheckPosting(record)) return record;
  const changed = state === 'closed';
  const history = record.postingHistory || [];
  const previous = history.at(-1);
  const append = state !== 'unknown' && (previous?.state !== state || previous.link !== record.jobLink || changed);
  const entries = changed && previous && previous.link === record.jobLink && previous.at === at && previous.state === state && !previous.to
    ? history.slice(0, -1) : history;
  return {...record, updatedAt: at, postingCheck: {state, at, link: record.jobLink, ...(state === 'unknown' && reason ? {reason} : {})},
    postingHistory: append ? [...entries, {state, at, link: record.jobLink, ...(changed ? {from: record.status, to: 'Vaga encerrada'} : {})}] : history,
    ...(changed ? {status: 'Vaga encerrada', nextAction: '', followupDate: ''} : {})};
}
