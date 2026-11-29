/**
 * Тул read_meter_readings — чтение показаний счётчика из .docx.
 *
 * Принимает параметр meterType: "electricity" | "water". По типу выбирается
 * путь к файлу из окружения:
 *   electricity → DOCX_PATH_ELECTRICITY (электроэнергия.docx)
 *   water       → DOCX_PATH_WATER       (водоканал.docx)
 *
 * Парсит HTML-таблицу, берёт последнюю строку: левая ячейка — дата (ДД.ММ.ГГ),
 * правая — показания. Структура таблиц идентична для обоих типов.
 *
 * Ошибки возвращаются строкой-описанием (не выбросом), чтобы LLM могла отреагировать
 * и скорректировать действия в ReAct-цикле.
 */
import { tool } from 'langchain';
import { z } from 'zod';
import mammoth from 'mammoth';
import { readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';

/** Типы счётчиков, поддерживаемые тулом. */
const METER_TYPES = ['electricity', 'water'] as const;

/** Схема входных параметров тулa. */
const ReadMeterReadingsSchema = z.object({
  meterType: z
    .enum(METER_TYPES)
    .describe(
      'Тип счётчика: "electricity" — электроэнергия (электроэнергия.docx), ' +
      '"water" — вода (водоканал.docx). Обязательный параметр.',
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

/**
 * Возвращает путь к .docx по типу счётчика из переменных окружения.
 * @throws Error если соответствующая переменная окружения не задана.
 */
function pathForMeterType(meterType: string): string {
  if (meterType === 'electricity') {
    const p = process.env.DOCX_PATH_ELECTRICITY;
    if (!p) throw new Error('DOCX_PATH_ELECTRICITY не задан в окружении');
    return p;
  }
  if (meterType === 'water') {
    const p = process.env.DOCX_PATH_WATER;
    if (!p) throw new Error('DOCX_PATH_WATER не задан в окружении');
    return p;
  }
  throw new Error(`неизвестный тип счётчика: ${meterType}`);
}

/** Человекочитаемая метка типа для сообщений об ошибках. */
function meterTypeLabel(meterType: string): string {
  return meterType === 'electricity' ? 'электроэнергия' : 'вода';
}

/** LangChain-тул чтения показаний счётчика. */
export const readMeterReadingsTool = tool(
  async ({ meterType }) => {
    try {
      const filePath = pathForMeterType(meterType);
      const reading = await readMeterReadingsFromFile(filePath);
      return JSON.stringify(reading);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      return `ошибка чтения показаний (${meterTypeLabel(meterType)}): ${msg}`;
    }
  },
  {
    name: 'read_meter_readings',
    description:
      'Читает показания счётчика из таблицы документа .docx. ' +
      'Параметр meterType обязателен: "electricity" (электроэнергия.docx) или "water" (водоканал.docx). ' +
      'Возвращает JSON последней строки таблицы: {"date":"ДД.ММ.ГГ","value":"показания"}. ' +
      'При ошибке возвращает строку с описанием ошибки.',
    schema: ReadMeterReadingsSchema,
  },
);
