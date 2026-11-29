import { readSettings } from './settings.js';

/** Sends a Telegram message. Throws a plain Error; the bot token never appears in messages or logs. */
export async function sendTelegram(config, token, chatId, text) {
  let response;
  try {
    response = await fetch(`${config.telegramApi}/bot${token}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: chatId, text }),
      signal: AbortSignal.timeout(8000),
    });
  } catch {
    throw new Error('تعذّر الاتصال بتليجرام، تأكد من اتصال السيرفر بالإنترنت');
  }
  if (!response.ok) {
    const detail = (await response.json().catch(() => ({}))).description ?? response.status;
    throw new Error(`تليجرام رفض الرسالة: ${detail}`);
  }
}

/** Fire-and-forget alerts for the team: a failed notification never affects the customer's request. */
export function createNotifier(db, config) {
  return (text) => {
    const { telegramEnabled, telegramToken, telegramChatId } = readSettings(db);
    if (!telegramEnabled || !telegramToken || !telegramChatId) return;
    sendTelegram(config, telegramToken, telegramChatId, text)
      .catch((error) => console.warn(`Notification not sent: ${error.message}`));
  };
}
