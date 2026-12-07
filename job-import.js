const READER_URL = 'https://r.jina.ai/';
const OCR_ASSETS = 'https://cdn.jsdelivr.net/npm/tesseract.js@6.0.1/dist/';
const OCR_INTEGRITY = 'sha384-r1ru3tcf6FhnCFR4B7pIFG+BhFF9LlFtz/P1y4pblWn3AGs9y3lBx5SKLNf4+rED';
const PUBLIC_LINK_ERROR = 'Informe o link público da vaga, começando com https:// ou http://.';
const UNREADABLE_LINK = 'Não consegui ler a descrição pelo link. Se a vaga exigir login ou bloquear a leitura, use “Ler prints”.';
const READER_RATE_LIMIT = 'O leitor de links atingiu o limite de consultas. Tente novamente em instantes ou use “Ler prints”.';
const UNREADABLE_SCREENSHOTS = 'Não consegui ler os prints. Tente imagens nítidas, com o texto da vaga visível.';
const MAX_DESCRIPTION_LENGTH = 30000;
let ocrLibraryPromise;

function parseUrl(value) {
  try { return new URL(value); } catch { return null; }
}

export function normalizeJobLink(value) {
  const url = parseUrl(String(value || '').trim());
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

export async function importJobFromLink(value, {fetchPage = fetch, signal} = {}) {
  const link = normalizeJobLink(value);
  const isLinkedIn = isLinkedInJobLink(link) && new URL(link).hostname !== 'lnkd.in';
  const headers = {Accept: 'application/json'};
  if (isLinkedIn) headers['X-Target-Selector'] = '.show-more-less-html__markup';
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
    const description = cleanJobText(data?.content);
    const pageTitle = String(data?.title || '').trim();
    if (data?.httpStatus >= 400 || description.length < 80
      || /^(?:(?:sign in|log in|login|entrar|cadastre-se)\b|authwall|access denied|attention required|just a moment|page not found|página não encontrada|verify you are human|linkedin login)/i.test(pageTitle)) {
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
    return {title: title.slice(0, 180), description: description.slice(0, MAX_DESCRIPTION_LENGTH), company: company.slice(0, 120), link};
  } catch (error) {
    if (signal?.aborted || error.message === UNREADABLE_LINK || error.message === READER_RATE_LIMIT) throw error;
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
