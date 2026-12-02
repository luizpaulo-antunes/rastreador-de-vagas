const PDFJS_MODULE_URL = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/build/pdf.mjs';
const PDFJS_WORKER_URL = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/build/pdf.worker.mjs';

let pdfModulePromise = null;

function defaultModuleLoader() {
  pdfModulePromise ||= import(PDFJS_MODULE_URL);
  return pdfModulePromise;
}

function normalizeExtractedText(value) {
  return String(value || '')
    .replace(/\u0000/g, '')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export async function extractPdfText(file, {
  loadPdfModule = defaultModuleLoader,
  workerUrl = PDFJS_WORKER_URL
} = {}) {
  if (!file || typeof file.arrayBuffer !== 'function') {
    throw new TypeError('Selecione um arquivo PDF válido.');
  }

  const pdfjs = await loadPdfModule();
  if (!pdfjs?.getDocument) throw new Error('Não foi possível iniciar o leitor de PDF.');
  if (pdfjs.GlobalWorkerOptions) pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;

  const bytes = new Uint8Array(await file.arrayBuffer());
  const loadingTask = pdfjs.getDocument({data: bytes});
  const document = await loadingTask.promise;
  const pages = [];

  try {
    for (let pageNumber = 1; pageNumber <= document.numPages; pageNumber += 1) {
      const page = await document.getPage(pageNumber);
      const content = await page.getTextContent();
      const lines = [];
      let currentLine = [];
      for (const item of content.items || []) {
        const text = String(item?.str || '').trim();
        if (text) currentLine.push(text);
        if (item?.hasEOL && currentLine.length) {
          lines.push(currentLine.join(' '));
          currentLine = [];
        }
      }
      if (currentLine.length) lines.push(currentLine.join(' '));
      pages.push(lines.join('\n'));
      page.cleanup?.();
    }
  } finally {
    await document.destroy?.();
    await loadingTask.destroy?.();
  }

  const text = normalizeExtractedText(pages.join('\n\n'));
  if (text.length < 40) {
    const error = new Error('Não foi possível ler texto suficiente deste PDF. Envie uma versão com texto selecionável, não apenas uma imagem digitalizada.');
    error.code = 'resume_text_unreadable';
    throw error;
  }
  return text;
}

export {normalizeExtractedText};
