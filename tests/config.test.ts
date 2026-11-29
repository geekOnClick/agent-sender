import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { loadEnv } from '../src/config/env.js';

describe('loadEnv', () => {
  const original = { ...process.env };

  beforeEach(() => {
    for (const k of [
      'ROUTERAI_API_KEY',
      'ROUTERAI_BASE_URL',
      'SENDER_LOGIN',
      'SENDER_PROVIDER',
      'DOCX_PATH_ELECTRICITY',
      'DOCX_PATH_WATER',
      'ELECTRICITY_RECIPIENT_EMAILS',
      'WATER_RECIPIENT_EMAILS',
      'EMAIL_HELPER_MCP_URL',
      'THREAD_ID',
    ]) {
      delete process.env[k];
    }
  });

  afterEach(() => {
    process.env = { ...original };
  });

  it('валидирует корректный набор переменных', () => {
    process.env.ROUTERAI_API_KEY = 'test-key';
    process.env.ROUTERAI_BASE_URL = 'https://routerai.ru/api/v1';
    process.env.SENDER_LOGIN = 'kozloww1508@yandex.ru';
    process.env.SENDER_PROVIDER = 'yandex';
    process.env.DOCX_PATH_ELECTRICITY = '/path/to/электроэнергия.docx';
    process.env.DOCX_PATH_WATER = '/path/to/водоканал.docx';
    process.env.ELECTRICITY_RECIPIENT_EMAILS = '["alexandr1508@mail.ru"]';
    process.env.WATER_RECIPIENT_EMAILS = '["voda@example.ru","owner@example.ru"]';
    process.env.EMAIL_HELPER_MCP_URL = 'http://127.0.0.1:3002/mcp';
    process.env.THREAD_ID = 'test-thread';

    const env = loadEnv();
    expect(env.ROUTERAI_API_KEY).toBe('test-key');
    expect(env.SENDER_PROVIDER).toBe('yandex');
    expect(env.DOCX_PATH_ELECTRICITY).toBe('/path/to/электроэнергия.docx');
    expect(env.DOCX_PATH_WATER).toBe('/path/to/водоканал.docx');
    expect(env.ELECTRICITY_RECIPIENT_EMAILS).toEqual(['alexandr1508@mail.ru']);
    expect(env.WATER_RECIPIENT_EMAILS).toEqual(['voda@example.ru', 'owner@example.ru']);
    expect(env.THREAD_ID).toBe('test-thread');
  });

  it('применяет значения по умолчанию', () => {
    process.env.ROUTERAI_API_KEY = 'k';
    process.env.SENDER_LOGIN = 'a@b.ru';
    process.env.SENDER_PROVIDER = 'yandex';
    process.env.DOCX_PATH_ELECTRICITY = '/e.docx';
    process.env.DOCX_PATH_WATER = '/w.docx';
    process.env.ELECTRICITY_RECIPIENT_EMAILS = '["a@b.ru"]';
    process.env.WATER_RECIPIENT_EMAILS = '["c@d.ru"]';

    const env = loadEnv();
    expect(env.ROUTERAI_BASE_URL).toBe('https://routerai.ru/api/v1');
    expect(env.EMAIL_HELPER_MCP_URL).toBe('http://127.0.0.1:3002/mcp');
    expect(env.THREAD_ID).toBe('meter-sender-thread-1');
  });

  it('выбрасывает при отсутствии обязательной переменной', () => {
    process.env.SENDER_LOGIN = 'a@b.ru';
    process.env.SENDER_PROVIDER = 'yandex';
    process.env.DOCX_PATH_ELECTRICITY = '/e.docx';
    process.env.DOCX_PATH_WATER = '/w.docx';
    process.env.ELECTRICITY_RECIPIENT_EMAILS = '["a@b.ru"]';
    process.env.WATER_RECIPIENT_EMAILS = '["c@d.ru"]';
    // ROUTERAI_API_KEY не задан

    expect(() => loadEnv()).toThrow(/ROUTERAI_API_KEY/);
  });

  it('выбрасывает при некорректном SENDER_PROVIDER', () => {
    process.env.ROUTERAI_API_KEY = 'k';
    process.env.SENDER_LOGIN = 'a@b.ru';
    process.env.SENDER_PROVIDER = 'gmail';
    process.env.DOCX_PATH_ELECTRICITY = '/e.docx';
    process.env.DOCX_PATH_WATER = '/w.docx';
    process.env.ELECTRICITY_RECIPIENT_EMAILS = '["a@b.ru"]';
    process.env.WATER_RECIPIENT_EMAILS = '["c@d.ru"]';

    expect(() => loadEnv()).toThrow(/SENDER_PROVIDER/);
  });

  it('выбрасывает при пустом массиве получателей', () => {
    process.env.ROUTERAI_API_KEY = 'k';
    process.env.SENDER_LOGIN = 'a@b.ru';
    process.env.SENDER_PROVIDER = 'yandex';
    process.env.DOCX_PATH_ELECTRICITY = '/e.docx';
    process.env.DOCX_PATH_WATER = '/w.docx';
    process.env.ELECTRICITY_RECIPIENT_EMAILS = '[]';
    process.env.WATER_RECIPIENT_EMAILS = '["c@d.ru"]';

    expect(() => loadEnv()).toThrow(/ELECTRICITY_RECIPIENT_EMAILS.*пуст/);
  });

  it('выбрасывает при невалидном email в массиве получателей', () => {
    process.env.ROUTERAI_API_KEY = 'k';
    process.env.SENDER_LOGIN = 'a@b.ru';
    process.env.SENDER_PROVIDER = 'yandex';
    process.env.DOCX_PATH_ELECTRICITY = '/e.docx';
    process.env.DOCX_PATH_WATER = '/w.docx';
    process.env.ELECTRICITY_RECIPIENT_EMAILS = '["valid@mail.ru","not-an-email"]';
    process.env.WATER_RECIPIENT_EMAILS = '["c@d.ru"]';

    expect(() => loadEnv()).toThrow(/ELECTRICITY_RECIPIENT_EMAILS/);
  });

  it('выбрасывает при некорректном JSON в массиве получателей', () => {
    process.env.ROUTERAI_API_KEY = 'k';
    process.env.SENDER_LOGIN = 'a@b.ru';
    process.env.SENDER_PROVIDER = 'yandex';
    process.env.DOCX_PATH_ELECTRICITY = '/e.docx';
    process.env.DOCX_PATH_WATER = '/w.docx';
    process.env.ELECTRICITY_RECIPIENT_EMAILS = 'hello';
    process.env.WATER_RECIPIENT_EMAILS = '["c@d.ru"]';

    expect(() => loadEnv()).toThrow(/ELECTRICITY_RECIPIENT_EMAILS/);
  });

  it('обрабатывает нескольких получателей воды', () => {
    process.env.ROUTERAI_API_KEY = 'k';
    process.env.SENDER_LOGIN = 'a@b.ru';
    process.env.SENDER_PROVIDER = 'yandex';
    process.env.DOCX_PATH_ELECTRICITY = '/e.docx';
    process.env.DOCX_PATH_WATER = '/w.docx';
    process.env.ELECTRICITY_RECIPIENT_EMAILS = '["a@b.ru"]';
    process.env.WATER_RECIPIENT_EMAILS = '["voda@example.ru","owner@example.ru","third@example.ru"]';

    const env = loadEnv();
    expect(env.WATER_RECIPIENT_EMAILS).toHaveLength(3);
    expect(env.WATER_RECIPIENT_EMAILS[0]).toBe('voda@example.ru');
  });
});
