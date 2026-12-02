import assert from 'node:assert/strict';
import test from 'node:test';

import {extractPdfText, normalizeExtractedText} from '../resume-pdf.js';

function fakePdfModule(pages) {
  let destroyed = false;
  const document = {
    numPages: pages.length,
    async getPage(number) {
      return {
        async getTextContent() { return {items: pages[number - 1]}; },
        cleanup() {}
      };
    },
    async destroy() { destroyed = true; }
  };
  return {
    GlobalWorkerOptions: {},
    getDocument() { return {promise: Promise.resolve(document), async destroy() {}}; },
    wasDestroyed() { return destroyed; }
  };
}

test('extrai texto por página e preserva quebras de linha úteis', async () => {
  const pdfjs = fakePdfModule([
    [{str: 'Luiz Paulo', hasEOL: true}, {str: 'Senior QA Engineer', hasEOL: true}],
    [{str: 'Playwright'}, {str: 'TypeScript', hasEOL: true}, {str: 'API automation', hasEOL: true}]
  ]);
  const text = await extractPdfText(
    {arrayBuffer: async () => new Uint8Array([1, 2, 3]).buffer},
    {loadPdfModule: async () => pdfjs, workerUrl: 'worker.mjs'}
  );
  assert.match(text, /Luiz Paulo\nSenior QA Engineer/);
  assert.match(text, /Playwright TypeScript\nAPI automation/);
  assert.equal(pdfjs.GlobalWorkerOptions.workerSrc, 'worker.mjs');
  assert.equal(pdfjs.wasDestroyed(), true);
});

test('rejeita PDF digitalizado sem texto suficiente', async () => {
  const pdfjs = fakePdfModule([[{str: 'CV', hasEOL: true}]]);
  await assert.rejects(
    extractPdfText({arrayBuffer: async () => new ArrayBuffer(1)}, {loadPdfModule: async () => pdfjs}),
    error => error.code === 'resume_text_unreadable'
  );
});

test('normaliza bytes nulos e excesso de linhas vazias', () => {
  assert.equal(normalizeExtractedText('A\u0000  \n\n\nB'), 'A\n\nB');
});
