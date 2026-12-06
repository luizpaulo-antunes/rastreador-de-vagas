import {buildCoverLetter} from './cover-letter.js?v=18';
import {analyzeJobDescription} from './profile-data.js?v=23';

// Only prefill an unambiguous address. Multiple contacts need a user choice.
export function emailFromJobDescription(description = '') {
  const addresses = String(description).match(/[A-Z0-9._%+-]+@[A-Z0-9](?:[A-Z0-9.-]*[A-Z0-9])?\.[A-Z]{2,}/gi) || [];
  const unique = [...new Set(addresses.map(address => address.toLowerCase()))];
  return unique.length === 1 ? unique[0] : '';
}

export function buildJobEmail({record = {}, profile, candidateName = '', language = 'pt-BR'} = {}) {
  const description = record.jobDescription || '';
  const analysis = profile ? analyzeJobDescription(description, {profile, title: record.role}) : null;
  const letter = buildCoverLetter({
    profile,
    analysis,
    jobTitle: record.role,
    jobDescription: description,
    company: record.company,
    candidateName,
    language
  });
  return {
    to: record.contactEmail || emailFromJobDescription(description),
    language: letter.language,
    subject: letter.subject,
    body: letter.body
  };
}

export function jobEmailLinks({to = '', subject = '', body = ''} = {}) {
  const recipient = String(to).trim();
  // Keep addresses in the recipient field and newlines out of mail headers.
  if (!/^[^\s@,;<>?&#]+@[^\s@,;<>?&#]+\.[^\s@,;<>?&#]+$/.test(recipient)) return null;
  const title = String(subject).replace(/[\r\n]+/g, ' ').trim();
  const message = String(body).replace(/\r?\n/g, '\r\n');
  return {
    mailto: `mailto:${encodeURIComponent(recipient)}?subject=${encodeURIComponent(title)}&body=${encodeURIComponent(message)}`,
    gmail: `https://mail.google.com/mail/?view=cm&fs=1&to=${encodeURIComponent(recipient)}&su=${encodeURIComponent(title)}&body=${encodeURIComponent(message)}`
  };
}
