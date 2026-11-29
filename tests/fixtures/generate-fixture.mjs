/**
 * Генератор тестового .docx-фикстуры для тестов тулa read_meter_readings.
 * Создаёт минимальный .docx с таблицей показаний (дата | значение).
 *
 * Запуск: node tests/fixtures/generate-fixture.mjs
 * (ESM .mjs — чтобы работать без tsx в тестах)
 */
import JSZip from 'jszip';
import { writeFile, mkdir } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));

/**
 * Генерирует .docx с таблицей показаний.
 * @param {Array<[string,string]>} rows — массив [дата, показания]
 * @param {string} outFile — путь выходного файла
 */
export async function generateFixtureDocx(rows, outFile) {
  const zip = new JSZip();

  // Минимальный document.xml с таблицей.
  const tableRows = rows
    .map(([date, value]) => {
      return `<w:tr>
        <w:tc><w:p><w:r><w:t>${escapeXml(date)}</w:t></w:r></w:p></w:tc>
        <w:tc><w:p><w:r><w:t>${escapeXml(value)}</w:t></w:r></w:p></w:tc>
      </w:tr>`;
    })
    .join('');

  const documentXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:body>
    <w:tbl>
      ${tableRows}
    </w:tbl>
  </w:body>
</w:document>`;

  zip.file('[Content_Types].xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
</Types>`);

  zip.folder('_rels')?.file('.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`);

  const wordFolder = zip.folder('word');
  wordFolder?.file('document.xml', documentXml);
  wordFolder?.folder('_rels')?.file('document.xml.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"></Relationships>`);

  const buffer = await zip.generateAsync({ type: 'nodebuffer' });
  await mkdir(dirname(outFile), { recursive: true });
  await writeFile(outFile, buffer);
  return outFile;
}

function escapeXml(s) {
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

// При запуске напрямую — генерируем стандартные фикстуры.
const isMain = process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1];
if (isMain) {
  const fixtures = [
    {
      file: join(__dirname, 'valid-meter.docx'),
      rows: [
        ['Дата', 'Показания'],
        ['18.12.25', '93254'],
        ['18.01.26', '94346'],
        ['16.02.26', '95524'],
        ['19.11.26', '07574'],
      ],
    },
    {
      file: join(__dirname, 'water-meter.docx'),
      rows: [
        ['Дата', 'Показания'],
        ['18.12.25', '00292'],
        ['18.01.26', '00296'],
        ['23.02.26', '00300'],
        ['19.11.26', '00328'],
      ],
    },
    {
      file: join(__dirname, 'empty-table.docx'),
      rows: [],
    },
    {
      file: join(__dirname, 'header-only.docx'),
      rows: [['Дата', 'Показания']],
    },
  ];

  for (const f of fixtures) {
    await generateFixtureDocx(f.rows, f.file);
    console.log('generated:', f.file);
  }
}
