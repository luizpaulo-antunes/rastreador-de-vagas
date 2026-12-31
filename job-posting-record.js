import {usesSeniorQaCriteria, evaluateSeniorQa} from './eligibility.js?v=1';
import {validDate} from './job-dates.js?v=23';
import {isLinkedInJobLink} from './job-import.js?v=61';
import {postingPlatform, workMode} from './job-discovery.js?v=61';
import {emailFromJobDescription} from './job-email.js?v=33';
import {savedJobFormDefaults} from './job-metrics.js?v=63';
import {analyzeJobDescription} from './profile-data.js?v=33';

export function fitScoreFromJob(job, profile) {
  const fromAnalysis = job.analysis?.overallScore;
  if (fromAnalysis !== null && fromAnalysis !== undefined && Number.isFinite(Number(fromAnalysis))) {
    return String(fromAnalysis);
  }
  if (job.fit !== undefined && job.fit !== null && String(job.fit).trim() !== '') return String(job.fit).trim();
  if (!profile || !job.description?.trim()) return '';
  const computed = analyzeJobDescription(job.description, {profile, title: job.title}).overallScore;
  return computed === null || computed === undefined ? '' : String(computed);
}

export function priorityFromFit(fitText) {
  if (fitText === '' || fitText === null || fitText === undefined) return 'Média';
  const score = Number(fitText);
  if (!Number.isFinite(score)) return 'Média';
  if (score >= 75) return 'Alta';
  if (score >= 50) return 'Média';
  return 'Baixa';
}

export function recordFromDiscoveredPosting(job, {id, profile, today, updatedAt = new Date().toISOString()}) {
  const platform = job.platform || postingPlatform(job.link);
  const posted = job.postedAt?.slice(0, 10);
  const fit = fitScoreFromJob(job, profile);
  return {
    ...savedJobFormDefaults(),
    id,
    updatedAt,
    company: job.company.trim(),
    role: job.title.trim(),
    jobLink: job.link,
    dateFound: today,
    source: isLinkedInJobLink(job.link) ? 'LinkedIn' : platform === 'Gupy' ? 'Gupy' : 'Site da empresa',
    sourceDetail: platform,
    postingPlatform: platform,
    ...(job.alternateLinks?.length ? {alternateLinks: job.alternateLinks.filter(Boolean)} : {}),
    ...(usesSeniorQaCriteria(profile) ? {postingEligibility: evaluateSeniorQa(job, workMode(job))} : {}),
    postingCheckedAt: job.checkedAt || updatedAt,
    postingVerification: job.verification || 'unconfirmed',
    postingDate: validDate(posted) ? posted : '',
    jobDescription: job.description || '',
    contactEmail: emailFromJobDescription(job.description || ''),
    arrangement: workMode(job) === 'remote' ? ['Remoto', job.location].filter(Boolean).join(' · ') : (job.location || ''),
    contract: job.contract || 'Não informado',
    priority: priorityFromFit(fit),
    fit
  };
}