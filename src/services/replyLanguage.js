import rules from '../../backend/app/services/reply_languages.json' with { type: 'json' };

const patterns = rules.map(([language, source]) => [language, new RegExp(source)]);

export function replyLanguage(message) {
  const text = message.trim().toLowerCase();
  return patterns.find(([, pattern]) => pattern.test(text))?.[0];
}
