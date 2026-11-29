/**
 * Human-in-the-loop обработка — предпросмотр письма и подтверждение оператором.
 *
 * При __interrupt__ от humanInTheLoopMiddleware (тул mail.send) выводит оператору
 * предпросмотр письма (получатель, тема, тело) и запрашивает подтверждение через
 * stdin. Возобновляет выполнение через Command({ resume: HITLResponse }).
 */
import readline from 'node:readline/promises';
import { stdin, stdout } from 'node:process';
import { Command } from '@langchain/langgraph';
import type { HITLRequest, HITLResponse } from 'langchain';
import type { Interrupt } from '@langchain/langgraph';

/** Извлекает HITLRequest из результата invoke (если есть interrupt). */
export function getHITLRequest(
  result: { __interrupt__?: Interrupt[] },
): HITLRequest | null {
  if (!result.__interrupt__ || result.__interrupt__.length === 0) {
    return null;
  }
  const interrupt = result.__interrupt__[0] as Interrupt<HITLRequest>;
  return interrupt.value ?? null;
}

/** Форматирует предпросмотр письма из actionRequest.args тулa mail.send. */
function formatPreview(request: HITLRequest): string {
  const action = request.actionRequests[0];
  if (!action) return '(нет данных о действии)';

  const args = action.args ?? {};
  const mail = (args.mail ?? {}) as {
    to?: Array<{ address?: string; name?: string }>;
    subject?: string;
    text?: string;
    html?: string;
  };
  const login = (args.login as string) ?? '(не задан)';
  const confirm = args.confirm as boolean | undefined;

  const toList = (mail.to ?? [])
    .map((t) => (t.name ? `${t.name} <${t.address}>` : t.address))
    .join(', ');

  return [
    '═══════════════════════════════════════════════════════════',
    '  ПРЕДПРОСМОТР ПИСЬМА (требуется подтверждение)',
    '═══════════════════════════════════════════════════════════',
    `  Отправитель (login): ${login}`,
    `  Получатель:          ${toList || '(не задан)'}`,
    `  Тема:                ${mail.subject ?? '(не задана)'}`,
    `  Автоотправка:        ${confirm ? 'да (confirm=true)' : 'нет'}`,
    '  ─────────────────────────────────────────────────────────',
    '  Тело письма:',
    '  ─────────────────────────────────────────────────────────',
    ...(mail.text ?? '(пусто)').split('\n').map((l) => `  ${l}`),
    '═══════════════════════════════════════════════════════════',
  ].join('\n');
}

/**
 * Обрабатывает HITL-паузу: печатает предпросмотр, запрашивает подтверждение,
 * возвращает Command для возобновления агента.
 *
 * @returns Command с решением оператора, либо null если interrupt не HITL.
 */
export async function handleHITLInterrupt(
  result: { __interrupt__?: Interrupt[] },
): Promise<Command | null> {
  const request = getHITLRequest(result);
  if (!request) return null;

  console.log(formatPreview(request));

  const rl = readline.createInterface({ input: stdin, output: stdout });
  try {
    const answer = await rl.question('\nОтправить письмо? (да/нет) [да]: ');
    const normalized = answer.trim().toLowerCase();
    // По умолчанию (пустой ввод) — подтверждение.
    const approved = normalized === '' || normalized === 'да' || normalized === 'y' || normalized === 'yes';

    const response: HITLResponse = {
      decisions: approved
        ? [{ type: 'approve' }]
        : [{ type: 'reject', message: 'Оператор отклонил отправку письма' }],
    };

    if (!approved) {
      console.log('❌ Отправка отклонена оператором.');
    } else {
      console.log('✅ Отправка подтверждена, выполняю...');
    }

    return new Command({ resume: response });
  } finally {
    rl.close();
  }
}
