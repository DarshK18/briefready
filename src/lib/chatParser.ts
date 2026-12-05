// Client-side WhatsApp export & Slack thread parser matching backend/chat_import.py.

const WA_IOS =
  /^\[(\d{1,2}\/\d{1,2}\/\d{2,4}),\s*(\d{1,2}:\d{2}(?::\d{2})?\s*(?:am|pm)?)\]\s*([^:]{1,80}):\s?(.*)$/i;
const WA_ANDROID =
  /^(\d{1,2}\/\d{1,2}\/\d{2,4}),\s*(\d{1,2}:\d{2}(?::\d{2})?\s*(?:am|pm)?)\s*-\s*([^:]{1,80}):\s?(.*)$/i;
const SLACK_HEAD =
  /^([A-Za-z][A-Za-z0-9 ._@-]{0,50}?)\s+(?:\[(\d{1,2}:\d{2}(?:\s*(?:AM|PM))?)\]|(\d{1,2}:\d{2}\s*(?:AM|PM)))\s*$/i;
const SLACK_INLINE = /^\[(\d{1,2}:\d{2}(?:\s*(?:AM|PM))?)\]\s*([^:]{1,60}):\s+(.+)$/i;

export interface ParsedChatMessage {
  date: string;
  time: string;
  sender: string;
  text: string;
}

export function parseChatExport(raw: string): {
  ok: boolean;
  format: 'whatsapp' | 'slack' | 'plain';
  messages: ParsedChatMessage[];
} {
  const lines = String(raw ?? '').split(/\r?\n/);
  const messages: ParsedChatMessage[] = [];
  let format: 'whatsapp' | 'slack' | 'plain' = 'plain';

  for (const line of lines) {
    if (!line.trim()) continue;
    const wa = line.match(WA_IOS) || line.match(WA_ANDROID);
    if (wa) {
      format = 'whatsapp';
      messages.push({ date: wa[1].trim(), time: wa[2].trim(), sender: wa[3].trim(), text: wa[4] });
      continue;
    }
    const slInline = line.match(SLACK_INLINE);
    if (slInline) {
      format = 'slack';
      messages.push({ date: '', time: slInline[1].trim(), sender: slInline[2].trim(), text: slInline[3] });
      continue;
    }
    const slHead = line.match(SLACK_HEAD);
    if (slHead) {
      format = 'slack';
      messages.push({
        date: '',
        time: (slHead[2] || slHead[3] || '').trim(),
        sender: slHead[1].trim(),
        text: '',
      });
      continue;
    }
    if (messages.length) {
      const prev = messages[messages.length - 1];
      prev.text = prev.text ? `${prev.text}\n${line}` : line;
    }
  }

  const cleaned = messages.filter((m) => m.text.trim());
  return { ok: cleaned.length > 0, format: cleaned.length ? format : 'plain', messages: cleaned };
}
