// Gera src/data/contractFixtures.ts a partir dos PDFs em public/contratos (mesma extração usada no upload).
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import fs from 'fs';
import path from 'path';

const dir = 'public/contratos';
const files = fs.readdirSync(dir).filter((f) => f.toLowerCase().endsWith('.pdf')).sort();
const out = [];
for (const fileName of files) {
  const doc = await pdfjs.getDocument({ data: new Uint8Array(fs.readFileSync(path.join(dir, fileName))), useSystemFonts: true }).promise;
  const pages = [];
  for (let i = 1; i <= doc.numPages; i++) {
    const tc = await (await doc.getPage(i)).getTextContent();
    let s = '';
    for (const it of tc.items) if ('str' in it) s += it.str + (it.hasEOL ? '\n' : '');
    pages.push(s);
  }
  out.push({ fileName, pages });
}
fs.writeFileSync(
  'src/data/contractFixtures.ts',
  `// Gerado por scripts/extract-contract-fixtures.mjs a partir de public/contratos. Não editar à mão.\nimport type { ContractSource } from '../engine/contractAnalyzer';\n\nexport const CONTRACT_FIXTURES: ContractSource[] = ${JSON.stringify(out, null, 2)};\n`
);
console.log(`${out.length} contratos extraídos`);
