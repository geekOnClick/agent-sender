/**
 * Тул read_meter_readings — чтение показаний счётчика из .docx.
 *
 * Читает документ электроэнергия.docx через mammoth (HTML), парсит HTML-таблицу,
 * берёт последнюю строку: левая ячейка — дата (ДД.ММ.ГГ), правая — показания.
 *
 * Ошибки возвращаются строкой-описанием (не выбросом), чтобы LLM могла отреагировать
 * и скорректировать действия в ReAct-цикле.
 */
import { tool } from 'langchain';
import { z } from 'zod';
import mammoth from 'mammoth';
import { readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';

/** Схема входных параметров тулa. */
const ReadMeterReadingsSchema = z.object({
  path: z
    .string()
    .optional()
    .describe(
      'Абсолютный путь к .docx файлу. Если не указан — берётся из окружения DOCX_PATH.',
    ),
});

/** Успешный результат чтения показаний. */
export interface MeterReading {
  date: string;
  value: string;
}

/**
 * Извлекает последнюю строку таблицы из HTML-представления .docx.
 * Возвращает { date, value } либо null, если таблица/строка некорректны.
 */
function extractLastRow(html: string): MeterReading | null {
  // Извлекаем все <tr>...</tr> из HTML. mammoth оборачивает ячейки в <td><p>...</p></td>.
  const rowMatches = html.match(/<tr>[\s\S]*?<\/tr>/gi);
  if (!rowMatches || rowMatches.length === 0) {
    return null;
  }

  // Пропускаем строку-заголовок (первую, если в ней «Дата»/«Показания»).
  // Берём последнюю строку с двумя непустыми ячейками.
  for (let i = rowMatches.length - 1; i >= 0; i--) {
    const row = rowMatches[i];
    const cells = row.match(/<td>[\s\S]*?<\/td>/gi);
    if (!cells || cells.length < 2) continue;

    const date = stripTags(cells[0]).trim();
    const value = stripTags(cells[1]).trim();

    // Пропускаем заголовок.
    if (/дата/i.test(date) || /показани/i.test(value)) continue;

    if (date && value) {
      return { date, value };
    }
  }

  return null;
}

/** Удаляет HTML-теги и нормализует пробелы. */
function stripTags(html: string): string {
  return html
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Читает .docx и возвращает показания последней строки.
 * Бросает Error с понятным сообщением при проблемах (файл не найден, нет таблицы).
 */
export async function readMeterReadingsFromFile(filePath: string): Promise<MeterReading> {
  if (!existsSync(filePath)) {
    throw new Error(`файл не найден: ${filePath}`);
  }

  // Проверяем, что это .docx (zip-архив) — mammoth падает с непонятной ошибкой на не-docx.
  let buffer: Buffer;
  try {
    buffer = await readFile(filePath);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    throw new Error(`не удалось прочитать файл: ${msg}`);
  }

  const firstBytes = buffer.subarray(0, 4);
  if (firstBytes[0] !== 0x50 || firstBytes[1] !== 0x4b) {
    // Не ZIP-сигнатура — точно не .docx
    throw new Error('файл не является валидным .docx (отсутствует ZIP-сигнатура)');
  }

  let html: string;
  try {
    const result = await mammoth.convertToHtml({ buffer });
    html = result.value;
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    throw new Error(`ошибка преобразования .docx: ${msg}`);
  }

  const reading = extractLastRow(html);
  if (!reading) {
    throw new Error('таблица показаний не найдена или пуста в документе');
  }

  return reading;
}

/** LangChain-тул чтения показаний счётчика. */
export const readMeterReadingsTool = tool(
  async ({ path: customPath }) => {
    const filePath = customPath ?? process.env.DOCX_PATH;
    if (!filePath) {
      return 'ошибка: путь к .docx не указан (аргумент path пуст, а DOCX_PATH не задан в окружении)';
    }

    try {
      const reading = await readMeterReadingsFromFile(filePath);
      return JSON.stringify(reading);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      return `ошибка чтения показаний: ${msg}`;
    }
  },
  {
    name: 'read_meter_readings',
    description:
      'Читает показания счётчика электроэнергии из таблицы документа .docx. ' +
      'Возвращает JSON последней строки таблицы: {"date":"ДД.ММ.ГГ","value":"показания"}. ' +
      'При ошибке возвращает строку с описанием ошибки.',
    schema: ReadMeterReadingsSchema,
  },
);
