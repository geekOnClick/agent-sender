import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { loadEnv } from '../src/config/env.js';

describe('loadEnv', () => {
  const original = { ...process.env };

  beforeEach(() => {
    // Очищаем релевантные переменные перед каждым тестом.
    for (const k of [
      'ROUTERAI_API_KEY',
      'ROUTERAI_BASE_URL',
      'SENDER_LOGIN',
      'SENDER_PROVIDER',
      'RECIPIENT_EMAIL',
      'DOCX_PATH',
      'EMAIL_HELPER_MCP_URL',
      'THREAD_ID',
    ]) {
      delete process.env[k];
    }
  });

  afterEach(() => {
    // Восстанавливаем исходное окружение.
    process.env = { ...original };
  });

  it('валидирует корректный набор переменных', () => {
    process.env.ROUTERAI_API_KEY = 'test-key';
    process.env.ROUTERAI_BASE_URL = 'https://routerai.ru/api/v1';
    process.env.SENDER_LOGIN = 'kozloww1508@yandex.ru';
    process.env.SENDER_PROVIDER = 'yandex';
    process.env.RECIPIENT_EMAIL = 'recipient@example.com';
    process.env.DOCX_PATH = '/path/to/электроэнергия.docx';
    process.env.EMAIL_HELPER_MCP_URL = 'http://127.0.0.1:3000/mcp';
    process.env.THREAD_ID = 'test-thread';

    const env = loadEnv();
    expect(env.ROUTERAI_API_KEY).toBe('test-key');
    expect(env.SENDER_PROVIDER).toBe('yandex');
    expect(env.RECIPIENT_EMAIL).toBe('recipient@example.com');
    expect(env.THREAD_ID).toBe('test-thread');
  });

  it('применяет значения по умолчанию', () => {
    process.env.ROUTERAI_API_KEY = 'k';
    process.env.SENDER_LOGIN = 'a@b.ru';
    process.env.SENDER_PROVIDER = 'yandex';
    process.env.RECIPIENT_EMAIL = 'a@b.ru';
    process.env.DOCX_PATH = '/p.docx';

    const env = loadEnv();
    expect(env.ROUTERAI_BASE_URL).toBe('https://routerai.ru/api/v1');
    expect(env.EMAIL_HELPER_MCP_URL).toBe('http://127.0.0.1:3000/mcp');
    expect(env.THREAD_ID).toBe('meter-sender-thread-1');
  });

  it('выбрасывает при отсутствии обязательной переменной', () => {
    process.env.SENDER_LOGIN = 'a@b.ru';
    process.env.SENDER_PROVIDER = 'yandex';
    process.env.RECIPIENT_EMAIL = 'a@b.ru';
    process.env.DOCX_PATH = '/p.docx';
    // ROUTERAI_API_KEY не задан

    expect(() => loadEnv()).toThrow(/ROUTERAI_API_KEY/);
  });

  it('выбрасывает при некорректном SENDER_PROVIDER', () => {
    process.env.ROUTERAI_API_KEY = 'k';
    process.env.SENDER_LOGIN = 'a@b.ru';
    process.env.SENDER_PROVIDER = 'gmail';
    process.env.RECIPIENT_EMAIL = 'a@b.ru';
    process.env.DOCX_PATH = '/p.docx';

    expect(() => loadEnv()).toThrow(/SENDER_PROVIDER/);
  });

  it('выбрасывает при некорректном email получателя', () => {
    process.env.ROUTERAI_API_KEY = 'k';
    process.env.SENDER_LOGIN = 'a@b.ru';
    process.env.SENDER_PROVIDER = 'yandex';
    process.env.RECIPIENT_EMAIL = 'not-an-email';
    process.env.DOCX_PATH = '/p.docx';

    expect(() => loadEnv()).toThrow(/RECIPIENT_EMAIL/);
  });
});
