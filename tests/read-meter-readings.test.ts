import { describe, it, expect, beforeAll } from 'vitest';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readMeterReadingsFromFile, readMeterReadingsTool } from '../src/tools/read-meter-readings.tool.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const fixturesDir = join(__dirname, 'fixtures');

describe('readMeterReadingsFromFile', () => {
  it('читает последнюю строку валидного документа', async () => {
    const reading = await readMeterReadingsFromFile(join(fixturesDir, 'valid-meter.docx'));
    expect(reading).toEqual({ date: '19.11.26', value: '07574' });
  });

  it('возвращает ошибку при пустой таблице', async () => {
    await expect(readMeterReadingsFromFile(join(fixturesDir, 'empty-table.docx'))).rejects.toThrow(
      /таблица показаний не найдена или пуста/,
    );
  });

  it('возвращает ошибку при только заголовке', async () => {
    await expect(readMeterReadingsFromFile(join(fixturesDir, 'header-only.docx'))).rejects.toThrow(
      /таблица показаний не найдена или пуста/,
    );
  });

  it('возвращает ошибку при отсутствии файла', async () => {
    await expect(readMeterReadingsFromFile(join(fixturesDir, 'nonexistent.docx'))).rejects.toThrow(
      /файл не найден/,
    );
  });

  it('возвращает ошибку для не-docx файла', async () => {
    // Создаём временный текстовый файл и проверяем сигнатуру.
    const { writeFile } = await import('node:fs/promises');
    const tmp = join(fixturesDir, 'not-docx.txt');
    await writeFile(tmp, 'это не docx');
    await expect(readMeterReadingsFromFile(tmp)).rejects.toThrow(/не является валидным \.docx/);
    const { unlink } = await import('node:fs/promises');
    await unlink(tmp);
  });
});

describe('readMeterReadingsTool', () => {
  beforeAll(() => {
    // Гарантируем, что DOCX_PATH не мешает тестам с явным path.
    delete process.env.DOCX_PATH;
  });

  it('возвращает JSON последней строки при успехе', async () => {
    const result = await readMeterReadingsTool.invoke({
      path: join(fixturesDir, 'valid-meter.docx'),
    });
    expect(JSON.parse(result as string)).toEqual({ date: '19.11.26', value: '07574' });
  });

  it('возвращает строку-ошибку при отсутствии файла', async () => {
    const result = await readMeterReadingsTool.invoke({
      path: join(fixturesDir, 'nonexistent.docx'),
    });
    expect(result).toMatch(/ошибка чтения показаний.*файл не найден/);
  });

  it('возвращает строку-ошибку при пустой таблице', async () => {
    const result = await readMeterReadingsTool.invoke({
      path: join(fixturesDir, 'empty-table.docx'),
    });
    expect(result).toMatch(/ошибка чтения показаний.*таблица показаний не найдена/);
  });

  it('возвращает ошибку, если path не указан и DOCX_PATH не задан', async () => {
    const result = await readMeterReadingsTool.invoke({});
    expect(result).toMatch(/путь к \.docx не указан/);
  });
});
