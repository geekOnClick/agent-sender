/**
 * Точка входа агента — npm start.
 *
 * Загружает окружение, подключается к MCP email-helper, создаёт агента,
 * формирует пусковое сообщение, крутит цикл invoke → HITL → resume,
 * выводит итог (✅ успех / ❌ ошибка) по каждому отправленному письму.
 */
import { loadEnv } from './config/env.js';
import { STARTER_PROMPT_TEMPLATE } from './config/constants.js';
import { createModel } from './llm/model.js';
import { loadEmailHelperTools } from './mcp/email-helper-client.js';
import { buildSystemPrompt } from './skills/system-prompt.js';
import { createMeterAgent } from './agents/create-agent.js';
import { readMeterReadingsTool } from './tools/read-meter-readings.tool.js';
import { handleHITLInterrupt } from './cli/hitl.js';

async function main(): Promise<void> {
  // 1. Окружение.
  let env;
  try {
    env = loadEnv();
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error(`❌ Ошибка конфигурации:\n${msg}`);
    process.exit(1);
  }

  console.log('▶ Запуск агента отправки показаний счётчиков...');
  console.log(`  Модель:             z-ai/glm-5.2 (RouterAI)`);
  console.log(`  Отправитель:        ${env.SENDER_LOGIN} (${env.SENDER_PROVIDER})`);
  console.log(`  Получатели эл-ва:   ${env.ELECTRICITY_RECIPIENT_EMAILS.join(', ')}`);
  console.log(`  Получатели воды:    ${env.WATER_RECIPIENT_EMAILS.join(', ')}`);
  console.log(`  Документ эл-ва:     ${env.DOCX_PATH_ELECTRICITY}`);
  console.log(`  Документ воды:      ${env.DOCX_PATH_WATER}`);
  console.log(`  MCP email-helper:   ${env.EMAIL_HELPER_MCP_URL}`);
  console.log(`  Thread ID:          ${env.THREAD_ID}`);
  console.log('');

  // 2. Загрузка MCP-тулов email-helper.
  let mcpTools;
  try {
    console.log('⏳ Подключение к MCP-серверу email-helper...');
    mcpTools = await loadEmailHelperTools(env.EMAIL_HELPER_MCP_URL);
    console.log(`✅ Загружено тулов email-helper: ${mcpTools.length}`);
    const names = mcpTools.map((t) => t.name).join(', ');
    console.log(`   Тулы: ${names}`);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error(
      `❌ Не удалось подключиться к MCP-серверу email-helper по адресу ${env.EMAIL_HELPER_MCP_URL}:\n   ${msg}\n\n` +
        `   Убедитесь, что MCP-сервер запущен:\n` +
        `     cd "/home/geekonclick/Рабочий стол/projects/email-helper"\n` +
        `     npm run mcp:http`,
    );
    process.exit(1);
  }
  console.log('');

  // 3. Создание агента.
  const model = createModel(env.ROUTERAI_API_KEY);
  const systemPrompt = buildSystemPrompt({ env });
  const { agent } = createMeterAgent({
    model,
    tools: [readMeterReadingsTool, ...mcpTools],
    systemPrompt,
  });

  // 4. Пусковое сообщение (оба типа счётчиков).
  const starterMessage = STARTER_PROMPT_TEMPLATE.replace(
    '{{ELECTRICITY_RECIPIENTS}}',
    env.ELECTRICITY_RECIPIENT_EMAILS.join(', '),
  ).replace('{{WATER_RECIPIENTS}}', env.WATER_RECIPIENT_EMAILS.join(', '));
  const threadConfig = { configurable: { thread_id: env.THREAD_ID }, recursionLimit: 80 };

  console.log('🚀 Запуск ReAct-цикла агента...\n');

  // 5. Цикл invoke → HITL → resume.
  // Стейт инициализируем объектом с null по обоим типам.
  let result = await agent.invoke(
    {
      messages: [{ role: 'user', content: starterMessage }],
      meterReadings: { electricity: null, water: null },
    },
    threadConfig,
  );

  // Обработка HITL-пауз (два письма → до двух прерываний).
  let safety = 0;
  while (result.__interrupt__ && safety < 5) {
    const resumeCommand = await handleHITLInterrupt(result);
    if (!resumeCommand) {
      console.error('❌ Неожиданный interrupt (не HITL), не могу продолжить.');
      process.exit(1);
    }
    result = await agent.invoke(resumeCommand, threadConfig);
    safety++;
  }
  if (result.__interrupt__ && safety >= 5) {
    console.error('❌ Превышен лимит HITL-циклов (5), завершаю.');
    process.exit(1);
  }

  // 6. Итог по каждому отправленному письму.
  console.log('\n═══════════════════════════════════════════════════════════');
  printSendResults(result);

  const lastMessage = result.messages?.[result.messages.length - 1];
  const content =
    typeof lastMessage?.content === 'string'
      ? lastMessage.content
      : JSON.stringify(lastMessage?.content ?? '');
  console.log('\n📝 Ответ агента:');
  console.log(content);
  console.log('═══════════════════════════════════════════════════════════');
}

/**
 * Анализирует историю сообщений и выводит итог по каждому вызову mail.send.
 * Ищем все ToolMessage от mail.send и извлекаем messageId/recipients из результата.
 */
function printSendResults(result: {
  messages?: Array<{ type?: string; name?: string; content?: unknown }>;
}): void {
  const messages = result.messages ?? [];
  const sendResults = messages.filter((m) => m.type === 'tool' && m.name === 'mail.send');

  if (sendResults.length === 0) {
    console.log('❌ Письма не были отправлены.');
    return;
  }

  for (const msg of sendResults) {
    const raw = msg.content;

    // content может быть строкой (JSON) или объектом — парсим в объект.
    let parsed: { messageId?: string; ready?: boolean; recipients?: string[] } = {};
    if (typeof raw === 'string') {
      try {
        parsed = JSON.parse(raw);
      } catch {
        // Оставляем пустым — ниже проверим текст на reject.
      }
    } else if (raw && typeof raw === 'object') {
      parsed = raw as typeof parsed;
    }

    const contentStr = typeof raw === 'string' ? raw : JSON.stringify(raw);
    const wasRejected = /reject|отклон|не отправлен/i.test(contentStr);

    if (parsed.ready && parsed.messageId) {
      console.log(`✅ ПИСЬМО ОТПРАВЛЕНО (Message-ID: ${parsed.messageId})`);
      if (Array.isArray(parsed.recipients) && parsed.recipients.length > 0) {
        console.log(`   Получатели: ${parsed.recipients.join(', ')}`);
      }
    } else if (wasRejected) {
      console.log('ℹ️ Письмо отклонено оператором.');
    } else {
      console.log('❌ Отправка не завершена успешно.');
    }
  }
}

main().catch((err) => {
  const msg = err instanceof Error ? err.message : String(err);
  console.error(`\n💥 Критическая ошибка:\n${msg}`);
  if (err instanceof Error && err.stack) {
    console.error(`\nStack trace:\n${err.stack}`);
  }
  process.exit(1);
});
