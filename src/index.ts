/**
 * Точка входа агента — npm start.
 *
 * Загружает окружение, подключается к MCP email-helper, создаёт агента,
 * формирует пусковое сообщение, крутит цикл invoke → HITL → resume,
 * выводит итог (✅ успех / ❌ ошибка).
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

  console.log('▶ Запуск агента отправки показаний счётчика...');
  console.log(`  Модель:          z-ai/glm-5.2 (RouterAI)`);
  console.log(`  Отправитель:     ${env.SENDER_LOGIN} (${env.SENDER_PROVIDER})`);
  console.log(`  Получатель:      ${env.RECIPIENT_EMAIL}`);
  console.log(`  Документ:        ${env.DOCX_PATH}`);
  console.log(`  MCP email-helper: ${env.EMAIL_HELPER_MCP_URL}`);
  console.log(`  Thread ID:       ${env.THREAD_ID}`);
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
  const systemPrompt = buildSystemPrompt({
    recipientEmail: env.RECIPIENT_EMAIL,
    senderLogin: env.SENDER_LOGIN,
    senderProvider: env.SENDER_PROVIDER,
    docxPath: env.DOCX_PATH,
  });
  const { agent } = createMeterAgent({
    model,
    tools: [readMeterReadingsTool, ...mcpTools],
    systemPrompt,
  });

  // 4. Пусковое сообщение.
  const starterMessage = STARTER_PROMPT_TEMPLATE.replace(
    '{{RECIPIENT_EMAIL}}',
    env.RECIPIENT_EMAIL,
  );
  const threadConfig = { configurable: { thread_id: env.THREAD_ID }, recursionLimit: 50 };

  console.log('🚀 Запуск ReAct-цикла агента...\n');

  // 5. Цикл invoke → HITL → resume.
  let result = await agent.invoke(
    {
      messages: [{ role: 'user', content: starterMessage }],
      meterReadings: null,
    },
    threadConfig,
  );

  // Обработка возможных HITL-пауз (может быть несколько, теоретически).
  let safety = 0;
  while (result.__interrupt__ && safety < 5) {
    const resumeCommand = await handleHITLInterrupt(result);
    if (!resumeCommand) {
      // Interrupt не от HITL — не можем обработать.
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

  // 6. Итог.
  console.log('\n═══════════════════════════════════════════════════════════');
  const lastMessage = result.messages?.[result.messages.length - 1];
  const content =
    typeof lastMessage?.content === 'string'
      ? lastMessage.content
      : JSON.stringify(lastMessage?.content ?? '');

  // Признаки успеха отправки: messageId или ready:true в tool-сообщениях ИЛИ
  // ключевые слова в финальном ответе модели (модель получает результат mail.send
  // и сама сообщает об успехе с идентификатором).
  const successIndicator = /ready[":\s]+true|"messageId"|message-?id/i;
  const sendToolResult = result.messages?.find(
    (m) => m.type === 'tool' && m.name === 'mail.send',
  );
  const sendToolContent = sendToolResult
    ? JSON.stringify(sendToolResult.content)
    : '';
  const hasSendSuccessInTool = successIndicator.test(sendToolContent);
  const hasSendSuccessInText = /успешно отправлено|письмо отправлено|message-?id/i.test(
    content,
  );
  const wasRejected = result.messages?.some(
    (m) =>
      typeof m.content === 'string' &&
      /оператор отклонил|reject|не отправлен|отклонено/i.test(m.content),
  );

  if (wasRejected && !hasSendSuccessInTool && !hasSendSuccessInText) {
    console.log('ℹ️ Письмо не отправлено (отклонено оператором).');
  } else if (hasSendSuccessInTool || hasSendSuccessInText) {
    // Извлечём messageId из tool-результата или из финального ответа.
    let messageId = '';
    const toolMatch = sendToolContent.match(/"messageId"\s*:\s*"([^"]+)"/i);
    if (toolMatch) {
      messageId = toolMatch[1];
    } else {
      const textMatch = String(content).match(
        /(?:message-?id|ID сообщения)[:\s]*([\w.\-@]+)/i,
      );
      if (textMatch) messageId = textMatch[1];
    }
    console.log('✅ ПИСЬМО УСПЕШНО ОТПРАВЛЕНО');
    if (messageId) console.log(`   Message-ID: ${messageId}`);
  } else {
    console.log('❌ Отправка не завершена успешно.');
  }

  console.log('\n📝 Ответ агента:');
  console.log(content);
  console.log('═══════════════════════════════════════════════════════════');
}

main().catch((err) => {
  const msg = err instanceof Error ? err.message : String(err);
  console.error(`\n💥 Критическая ошибка:\n${msg}`);
  if (err instanceof Error && err.stack) {
    console.error(`\nStack trace:\n${err.stack}`);
  }
  process.exit(1);
});
