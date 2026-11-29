import { describe, it, expect, beforeAll } from 'vitest';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readMeterReadingsFromFile, readMeterReadingsTool } from '../src/tools/read-meter-readings.tool.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const fixturesDir = join(__dirname, 'fixtures');

describe('readMeterReadingsFromFile', () => {
  it('читает последнюю строку валидного документа (электричество)', async () => {
    const reading = await readMeterReadingsFromFile(join(fixturesDir, 'valid-meter.docx'));
    expect(reading).toEqual({ date: '19.11.26', value: '07574' });
  });

  it('читает последнюю строку валидного документа (вода)', async () => {
    const reading = await readMeterReadingsFromFile(join(fixturesDir, 'water-meter.docx'));
    expect(reading).toEqual({ date: '19.11.26', value: '00328' });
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
    // Задаём пути из окружения для обоих типов.
    process.env.DOCX_PATH_ELECTRICITY = join(fixturesDir, 'valid-meter.docx');
    process.env.DOCX_PATH_WATER = join(fixturesDir, 'water-meter.docx');
  });

  it('возвращает JSON последней строки для электричества', async () => {
    const result = await readMeterReadingsTool.invoke({
      meterType: 'electricity',
    });
    expect(JSON.parse(result as string)).toEqual({ date: '19.11.26', value: '07574' });
  });

  it('возвращает JSON последней строки для воды', async () => {
    const result = await readMeterReadingsTool.invoke({
      meterType: 'water',
    });
    expect(JSON.parse(result as string)).toEqual({ date: '19.11.26', value: '00328' });
  });

  it('возвращает строку-ошибку при отсутствии файла электричества', async () => {
    const saved = process.env.DOCX_PATH_ELECTRICITY;
    process.env.DOCX_PATH_ELECTRICITY = join(fixturesDir, 'nonexistent.docx');
    try {
      const result = await readMeterReadingsTool.invoke({ meterType: 'electricity' });
      expect(result).toMatch(/ошибка чтения показаний.*файл не найден/);
    } finally {
      process.env.DOCX_PATH_ELECTRICITY = saved;
    }
  });

  it('возвращает строку-ошибку при отсутствии файла воды', async () => {
    const saved = process.env.DOCX_PATH_WATER;
    process.env.DOCX_PATH_WATER = join(fixturesDir, 'nonexistent.docx');
    try {
      const result = await readMeterReadingsTool.invoke({ meterType: 'water' });
      expect(result).toMatch(/ошибка чтения показаний.*файл не найден/);
    } finally {
      process.env.DOCX_PATH_WATER = saved;
    }
  });

  it('возвращает ошибку, если переменная окружения не задана', async () => {
    const saved = process.env.DOCX_PATH_ELECTRICITY;
    delete process.env.DOCX_PATH_ELECTRICITY;
    try {
      const result = await readMeterReadingsTool.invoke({ meterType: 'electricity' });
      expect(result).toMatch(/DOCX_PATH_ELECTRICITY не задан/);
    } finally {
      process.env.DOCX_PATH_ELECTRICITY = saved;
    }
  });
});
