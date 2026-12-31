const READER_URL = 'https://r.jina.ai/';
const OCR_ASSETS = 'https://cdn.jsdelivr.net/npm/tesseract.js@6.0.1/dist/';
const OCR_INTEGRITY = 'sha384-r1ru3tcf6FhnCFR4B7pIFG+BhFF9LlFtz/P1y4pblWn3AGs9y3lBx5SKLNf4+rED';
const PUBLIC_LINK_ERROR = 'Informe o link público da vaga, começando com https:// ou http://.';
const UNREADABLE_LINK = 'Não consegui ler a descrição pelo link. Se a vaga exigir login ou bloquear a leitura, use “Ler prints”.';
const MULTIPLE_POSTINGS = 'Este link contém várias vagas. Abra a vaga desejada e importe o link individual.';
const READER_RATE_LIMIT = 'O leitor de links atingiu o limite de consultas. Tente novamente em instantes ou use “Ler prints”.';
const UNREADABLE_SCREENSHOTS = 'Não consegui ler os prints. Tente imagens nítidas, com o texto da vaga visível.';
const MAX_DESCRIPTION_LENGTH = 30000;
let ocrLibraryPromise;

function parseUrl(value) {
  try { return new URL(value); } catch { return null; }
}

export function normalizeJobLink(value) {
  const input = String(value || '').trim();
  const markdown = input.match(/^\[[^\]\n]*\]\((https?\\?:\/\/[^\s<>]+)\)$/i);
  const address = (markdown?.[1] || input).replace(/^(https?)\\:\/\//i, '$1://');
  const url = parseUrl(/^vagas\.jobii\.com\.br\/vagas\/\d+(?:[/?#]|$)/i.test(address) ? 'https://' + address : address);
  const hostname = url?.hostname;
  if (!url || !['https:', 'http:'].includes(url.protocol) || url.username || url.password || url.port
    || !hostname.includes('.') || /^\d+\.\d+\.\d+\.\d+$/.test(hostname) || hostname.includes(':')
    || /(?:^|\.)(?:localhost|local|internal|lan|home\.arpa)\.?$/i.test(hostname) || url.href.length > 2048) {
    throw new Error(PUBLIC_LINK_ERROR);
  }

  url.hash = '';
  for (const key of [...url.searchParams.keys()]) {
    if (/^(?:utm_.*|fbclid|gclid|trk|trackingId|refId)$/i.test(key)) url.searchParams.delete(key);
  }
  if (isLinkedInJobLink(url.href) && url.pathname.startsWith('/jobs/search')) {
    const jobId = url.searchParams.get('currentJobId');
    if (/^\d+$/.test(jobId || '')) return `https://www.linkedin.com/jobs/view/${jobId}/`;
  }
  return url.href;
}

export function isLinkedInJobLink(link) {
  const host = parseUrl(link)?.hostname || '';
  return /(?:^|\.)linkedin\.com$/i.test(host) || host === 'lnkd.in';
}

function cleanJobText(value) {
  return String(value || '')
    .replace(/\r\n?/g, '\n')
    .replace(/!\[[^\]\n]*\]\([^\n)]*\)/g, '')
    .replace(/\[([^\]\n]+)\]\(https?:\/\/[^\n)]*\)/gi, '$1')
    .replace(/^[ \t]+|[ \t]+$/gm, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function linkedInJobFields(pageTitle) {
  const title = pageTitle.replace(/\s*\|\s*(?:LinkedIn.*|(?:Empleos|Empregos) de LinkedIn)$/i, '');
  const portuguese = title.match(/^(.+?) na empresa (.+?)(?:\s+[–—-]\s+.+)?$/i);
  if (portuguese) return {title: portuguese[1], company: portuguese[2]};
  const english = title.match(/^(.+?) hiring (.+?)(?: in .+)?$/i);
  if (english) return {title: english[2], company: english[1]};
  return {title, company: ''};
}

function htmlFragment(html) {
  // A template keeps remote markup inert, including scripts and resource URLs.
  const template = document.createElement('template');
  template.innerHTML = html;
  return template.content;
}

function postingText(value) {
  if (Array.isArray(value)) return value.map(postingText).filter(Boolean).join('\n');
  if (value && typeof value === 'object') return postingText(value.description || value.name);
  if (typeof value !== 'string') return '';
  if (!/[<&]/.test(value)) return value.trim();
  const fragment = htmlFragment(value);
  fragment.querySelectorAll('script,style,template,iframe,form,[hidden]').forEach(node => node.remove());
  for (const br of fragment.querySelectorAll('br')) br.replaceWith('\n');
  for (const node of fragment.querySelectorAll('h1,h2,h3,h4,h5,h6,p,div,ul,ol,li,tr,section')) {
    const heading = /^H([1-6])$/.exec(node.tagName);
    const prefix = heading ? '#'.repeat(Number(heading[1])) + ' ' : node.tagName === 'LI' ? '- ' : '';
    node.before('\n' + prefix);
    node.after('\n');
  }
  return fragment.textContent.replace(/\u00a0/g, ' ').replace(/^-\s*\n\s*(?=\S)/gm, '- ').trim();
}

function collectPostings(node, postings) {
  if (Array.isArray(node)) {
    node.forEach(item => collectPostings(item, postings));
  } else if (node && typeof node === 'object') {
    if ([node['@type']].flat().some(type => /^(?:https?:\/\/schema\.org\/)?JobPosting$/i.test(type))) {
      postings.push(node);
    } else {
      Object.values(node).forEach(child => collectPostings(child, postings));
    }
  }
}

export function selectJobPosting(scripts, link) {
  const postings = [];
  for (const script of scripts) {
    try { collectPostings(JSON.parse(script), postings); } catch { /* Other blocks can still be usable. */ }
  }
  const unique = [...new Map(postings.map(job => [JSON.stringify([job.title, job.description, job.url, job.identifier]), job])).values()];
  if (unique.length <= 1) return unique[0];
  const matches = unique.filter(item => {
    const href = item.url || item['@id'];
    if (typeof href !== 'string' || href.startsWith('#')) return false;
    try {
      const target = new URL(normalizeJobLink(new URL(href, link).href));
      const current = new URL(link);
      return target.origin === current.origin && target.pathname.replace(/\/$/, '') === current.pathname.replace(/\/$/, '')
        && (!target.search || target.search === current.search);
    } catch { return false; }
  });
  if (matches.length !== 1) throw new Error(MULTIPLE_POSTINGS);
  return matches[0];
}

function structuredSalary(salary) {
  if (!salary) return '';
  const value = salary.value || salary;
  const amount = [value.minValue, value.maxValue].filter(v => v != null).join('–') || value.value || (typeof value === 'number' ? value : '');
  return amount ? [salary.currency, amount, value.unitText].filter(Boolean).join(' ') : '';
}

function structuredJob(data, link) {
  if (!data?.html || typeof document === 'undefined') return null;
  const scripts = htmlFragment(data.html).querySelectorAll('script[type="application/ld+json" i]');
  const job = selectJobPosting([...scripts].map(script => script.textContent), link);
  if (!job) return null;
  const parts = [postingText(job.description)];
  for (const [field, heading] of Object.entries({responsibilities: 'Responsabilidades', qualifications: 'Requisitos', experienceRequirements: 'Requisitos de experiência', educationRequirements: 'Formação exigida', skills: 'Habilidades'})) {
    const detail = postingText(job[field]);
    if (detail && !parts[0].includes(detail)) parts.push('## ' + heading + '\n' + detail);
  }
  return {
    title: postingText(job.title), company: postingText(job.hiringOrganization?.name || job.hiringOrganization),
    description: parts.join('\n\n').trim(),
    location: [].concat(job.applicantLocationRequirements || []).map(place => place.name || place.address?.addressCountry).filter(Boolean).join(' · '),
    salary: structuredSalary(job.baseSalary),
    workplace: job.jobLocationType === 'TELECOMMUTE' ? 'remote' : '',
    postedAt: typeof job.datePosted === 'string' ? job.datePosted : '',
    expiresAt: typeof job.validThrough === 'string' ? job.validThrough : '',
    contract: [].concat(job.employmentType || []).find(value => ['CLT', 'PJ'].includes(value)) || ''
  };
}

async function importJobii(link, id, fetchPage, signal) {
  const response = await fetchPage('https://services.jobii.com.br/portal/jobs/' + id, {
    credentials: 'omit', referrerPolicy: 'no-referrer',
    signal: AbortSignal.any([AbortSignal.timeout(25000), ...(signal ? [signal] : [])])
  });
  if (response.status === 404 || response.status === 410) throw new Error('Esta vaga não está mais disponível na Jobii.');
  if (!response.ok) throw new Error('A Jobii não retornou os dados da vaga. Tente novamente em instantes.');
  const job = await response.json();
  const body = cleanJobText(postingText(job?.description)).replace(/\u00a0/g, ' ');
  if (String(job?.id) !== id || !job.name?.trim() || !body) throw new Error(UNREADABLE_LINK);
  const title = job.name.trim();
  const level = job.experience?.trim();
  const contract = Array.isArray(job.hireFormat) ? job.hireFormat.filter(Boolean).join(' / ') : '';
  // Some postings identify the employer only in their explicit company heading.
  const companyHeading = body.match(/^[^\p{L}\p{N}\n]*Sobre (?:a|o) (\p{Lu}[^:\n]{0,99}):\s*$/mu)?.[1];
  const company = /^(?:Vaga|Empresa|Cargo|Oportunidade|Time|Equipe|Projeto|Área|Posição)$/iu.test(companyHeading) ? '' : companyHeading;
  const sections = [body];
  for (const [heading, skills] of [['Competências técnicas', job.hardSkills], ['Competências comportamentais', job.softSkills]]) {
    if (Array.isArray(skills) && skills.length) sections.push(heading + '\n' + skills.join(', '));
  }
  return {
    title: level && !title.toLocaleLowerCase('pt-BR').includes(level.toLocaleLowerCase('pt-BR')) ? title + ' — ' + level : title,
    company: company || '', description: sections.join('\n\n').slice(0, MAX_DESCRIPTION_LENGTH),
    workplace: job.workFormat || '', location: job.address || '', contract, link, platform: 'Jobii',
    ...(job.status?.name === 'OPENED' ? {verification: 'published'} : {}),
    ...(/^(?:CLOSED|CANCELLED|CANCELED|EXPIRED)$/.test(job.status?.name || '') ? {closed: true} : {})
  };
}

export async function importJobFromLink(value, {fetchPage = fetch, signal} = {}) {
  const link = normalizeJobLink(value);
  const url = new URL(link);
  const jobiiId = url.hostname === 'vagas.jobii.com.br' && url.pathname.match(/^\/vagas\/(\d+)\/?$/)?.[1];
  if (jobiiId) {
    try { return await importJobii(link, jobiiId, fetchPage, signal); }
    catch (error) {
      if (signal?.aborted) throw error;
      if (error instanceof TypeError || error instanceof SyntaxError || error.name === 'TimeoutError') {
        throw new Error('Não foi possível ler os dados da Jobii. Tente novamente em instantes.');
      }
      throw error;
    }
  }
  const isLinkedIn = isLinkedInJobLink(link) && url.hostname !== 'lnkd.in';
  const headers = {Accept: 'application/json'};
  if (isLinkedIn) headers['X-Target-Selector'] = '.show-more-less-html__markup';
  else headers['X-Respond-With'] = 'html+content';
  try {
    const response = await fetchPage(READER_URL + link, {
      headers,
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      signal: AbortSignal.any([AbortSignal.timeout(25000), ...(signal ? [signal] : [])]),
    });
    if (response.status === 429) throw new Error(READER_RATE_LIMIT);
    if (!response.ok) throw new Error(UNREADABLE_LINK);

    const {data} = await response.json();
    const pageTitle = String(data?.title || '').trim();
    if (data?.httpStatus >= 400
      || /^(?:(?:sign in|log in|login|entrar|cadastre-se)\b|authwall|access denied|attention required|just a moment|page not found|página não encontrada|verify you are human|linkedin login)/i.test(pageTitle)) {
      throw new Error(UNREADABLE_LINK);
    }
    const posting = structuredJob(data, link);
    const structuredDescription = cleanJobText(posting?.description);
    const readableText = cleanJobText(data?.content);
    const teaser = structuredDescription.length < 250 && readableText.length > structuredDescription.length * 2
      && /(?:responsibilit|responsabilidad|requisit|qualifica|requirements|what you)/i.test(readableText);
    const useStructured = structuredDescription.length >= 24 && !teaser;
    const description = useStructured ? structuredDescription : readableText;
    if (!useStructured && (description.length < 80
      || (description.length < 1500 && /(?:verify (?:that )?you are human|checking your browser|enable javascript and cookies to continue|faça login para (?:ver|visualizar) (?:a|esta) vaga|sign in to (?:see|view) (?:this|the) job)/i.test(description)))) {
      throw new Error(UNREADABLE_LINK);
    }
    const siteName = String(data?.metadata?.['og:site_name'] || '').trim();
    const suffix = siteName && [' - ', ' – ', ' — ', ' | ']
      .map(separator => separator + siteName)
      .find(candidate => pageTitle.endsWith(candidate));
    const {title, company} = isLinkedInJobLink(link) ? linkedInJobFields(pageTitle) : {
      title: suffix ? pageTitle.slice(0, -suffix.length) : pageTitle,
      company: siteName.replace(/^(?:careers at|carreiras na|carreiras no)\s+/i, ''),
    };
    const closed = /\b(?:vaga encerrada|vaga expirada|this job is no longer accepting applications|applications (?:are )?closed)\b/i.test(pageTitle + '\n' + readableText.slice(0, 1500));
    return {
      title: (posting?.title || title).slice(0, 180), description: description.slice(0, MAX_DESCRIPTION_LENGTH),
      company: (posting?.company || company).slice(0, 120), link,
      ...(closed ? {closed} : {}),
      ...Object.fromEntries(['workplace', 'postedAt', 'expiresAt', 'contract', 'salary', 'location'].filter(key => posting?.[key]).map(key => [key, posting[key]]))
    };
  } catch (error) {
    if (signal?.aborted || [UNREADABLE_LINK, READER_RATE_LIMIT, MULTIPLE_POSTINGS].includes(error.message)) throw error;
    throw new Error(globalThis.navigator?.onLine === false ? 'Conecte-se à internet para importar um link.' : UNREADABLE_LINK);
  }
}

function loadOcrLibrary() {
  if (!ocrLibraryPromise) {
    ocrLibraryPromise = new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = OCR_ASSETS + 'tesseract.min.js';
      script.integrity = OCR_INTEGRITY;
      script.crossOrigin = 'anonymous';
      script.onload = () => resolve(globalThis.Tesseract);
      script.onerror = () => {
        ocrLibraryPromise = undefined;
        script.remove();
        reject(new Error('Não foi possível carregar o leitor de imagens. Verifique sua conexão e tente novamente.'));
      };
      document.head.append(script);
    });
  }
  return ocrLibraryPromise;
}

function screenshotFields(texts) {
  const description = cleanJobText(texts.join('\n\n'))
    .replace(/([^\n.!?:;])\n(?=\p{Ll})/gu, '$1 ')
    .slice(0, MAX_DESCRIPTION_LENGTH);
  if (description.length < 24) throw new Error(UNREADABLE_SCREENSHOTS);
  const firstLine = description.split('\n').find(line => (
    /\p{L}{2}/u.test(line) && !/^(?:linkedin|vagas?|jobs?|search|pesquisar|ver vaga|view job)$/i.test(line)
      && !/^\d{1,2}:\d{2}\b/.test(line)
  )) || '';
  const title = firstLine.length <= 110
    && !/^(?:[-*•▪◦‣]|sobre|about|responsabilit|responsabilidade|requisit|qualifica|requirement|what |prefer|experience|experiência)/i.test(firstLine)
    && !/[.!?:;]$/.test(firstLine) ? firstLine : '';
  return {title, description};
}

export async function importJobFromScreenshots(files, {loadOcr = loadOcrLibrary, onProgress = () => {}, signal} = {}) {
  if (files.length < 1 || files.length > 6 || files.some(file => file.size > 12 * 1024 * 1024
    || !(/^image\/(?:png|jpeg|webp)$/i.test(file.type) || (!file.type && /\.(?:png|jpe?g|webp)$/i.test(file.name))))) {
    throw new Error('Selecione até 6 prints em PNG, JPG ou WebP, de até 12 MB cada.');
  }

  const deadline = AbortSignal.any([AbortSignal.timeout(120000), ...(signal ? [signal] : [])]);
  let workerPromise;
  let stop;
  try {
    deadline.throwIfAborted();
    const stopped = new Promise((_, reject) => {
      stop = () => reject(deadline.reason);
      deadline.addEventListener('abort', stop, {once: true});
    });
    const ocr = await Promise.race([loadOcr(), stopped]);
    const workerFailed = new Promise((_, reject) => {
      workerPromise = ocr.createWorker('por+eng', 1, {
        workerPath: OCR_ASSETS + 'worker.min.js',
        errorHandler: reject,
      });
    });
    const worker = await Promise.race([workerPromise, workerFailed, stopped]);
    await Promise.race([worker.setParameters({tessedit_pageseg_mode: '3'}), stopped]);
    const texts = [];
    for (const [index, file] of files.entries()) {
      onProgress(index + 1, files.length);
      const {data} = await Promise.race([worker.recognize(file), stopped]);
      texts.push(data.text);
    }
    return screenshotFields(texts);
  } catch (error) {
    if (signal?.aborted) throw error;
    if (globalThis.navigator?.onLine === false) throw new Error('Conecte-se à internet para carregar o leitor de prints.');
    throw new Error(UNREADABLE_SCREENSHOTS);
  } finally {
    if (stop) deadline.removeEventListener('abort', stop);
    void workerPromise?.then(worker => worker.terminate()).catch(() => {});
  }
}
