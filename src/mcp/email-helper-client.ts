/**
 * MCP-клиент email-helper — подключение по HTTP и загрузка тулов как LangChain-tools.
 *
 * Сервер email-helper запускается вручную (npm run mcp:http), агент подключается
 * к EMAIL_HELPER_MCP_URL. Загружаются тулы mail_connect, mail_send и др.
 */
import { MultiServerMCPClient } from '@langchain/mcp-adapters';
import type { DynamicStructuredTool } from '@langchain/core/tools';
import type { StructuredToolInterface } from '@langchain/core/tools';

/**
 * Создаёт MCP-клиент к email-helper и загружает тулы.
 * @param mcpUrl — URL HTTP-транспорта MCP-сервера email-helper.
 * @returns массив LangChain-тулов (mail_connect, mail_send, ...).
 */
export async function loadEmailHelperTools(
  mcpUrl: string,
): Promise<StructuredToolInterface[]> {
  const client = new MultiServerMCPClient({
    // Без префикса сервера: оригинальные имена mail.connect/mail.send.
    prefixToolNameWithServerName: false,
    servers: {
      emailHelper: {
        transport: 'http',
        url: mcpUrl,
      },
    },
  });

  const tools = await client.getTools();
  return tools as unknown as StructuredToolInterface[];
}

/** Имя тулa отправки (MCP-сервер экспонирует mail.send). */
export const MAIL_SEND_TOOL_NAME = 'mail.send';

/** Имя тулa подключения (MCP-сервер экспонирует mail.connect). */
export const MAIL_CONNECT_TOOL_NAME = 'mail.connect';

// re-export для тип-совместимости с DynamicStructuredTool при необходимости.
export type { DynamicStructuredTool };
