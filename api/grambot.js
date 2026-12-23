import { replyLanguage } from '../src/services/replyLanguage.js';

// Hosted demo only. Village records are handled locally and never included here.
const callers = new Map();

function allowed(ip) {
  const minute = Math.floor(Date.now() / 60000);
  for (const [key, entry] of callers) if (entry.minute !== minute) callers.delete(key);
  const entry = callers.get(ip) || {minute, count: 0};
  if (callers.size >= 2048 || entry.count >= 12) return false;
  entry.count++;
  callers.set(ip, entry);
  return true;
}

function redact(text) {
  return text.replace(/[\w.+-]+@[\w.-]+\.\w+/g, '[email]')
    .replace(/(?:\+?\d[ -]?){10,16}/g, '[number]');
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).end();
  if (req.headers.origin !== 'https://' + req.headers.host) return res.status(403).end();
  if (!req.headers['content-type']?.startsWith('application/json')) return res.status(415).end();
  const key = process.env.GEMINI_API_KEY?.trim();
  if (!key) return res.status(503).json({error: 'unconfigured'});
  const {message, turns = []} = req.body || {};
  if (typeof message !== 'string' || !message.trim() || message.length > 3000 ||
      !Array.isArray(turns) || turns.length > 16 ||
      turns.some(t => !['user', 'assistant'].includes(t?.sender) || typeof t.text !== 'string' || t.text.length > 6000)) {
    return res.status(400).end();
  }
  if (!allowed(req.headers['x-real-ip'] || req.socket.remoteAddress)) return res.status(429).end();
  const contents = [];
  for (const turn of [...turns, {sender:'user', text:message}]) {
    const role = turn.sender === 'user' ? 'user' : 'model';
    if (!contents.length && role === 'model') continue;
    if (contents.at(-1)?.role === role) contents.pop();
    contents.push({role, parts:[{text:redact(turn.text.slice(0,3000))}]});
  }
  const language = replyLanguage(message);
  const instruction = language === 'hi' ? 'Reply in Hindi in Devanagari only. Avoid Roman Hindi and Hinglish.'
    : language === 'hinglish' ? 'Reply only in Hinglish, conversational Hindi written in English letters. Never use Devanagari or English-only prose.'
    : language === 'en' ? 'Reply in English only. Avoid Hinglish.' : 'Use the language of the latest question.';
  const model = process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite';
  try {
    const response = await fetch('https://generativelanguage.googleapis.com/v1beta/models/' +
      encodeURIComponent(model) + ':streamGenerateContent?alt=sse', {
      method:'POST', headers:{'Content-Type':'application/json', 'x-goog-api-key':key},
      signal:AbortSignal.timeout(40000),
      body:JSON.stringify({
        systemInstruction:{parts:[{text:'You are GramBot in the GramVerse AI demo. Earlier messages provide context only. ' + instruction + ' Answer general questions and help draft grievances. You cannot access village records or submit forms. Never invent local facts or ask for sensitive identifiers.'}]},
        contents, generationConfig:{maxOutputTokens:1536, temperature:0.4}
      })
    });
    if (!response.ok) return res.status(response.status === 429 ? 429 : 502).end();
    res.setHeader('Content-Type','application/x-ndjson');
    let pending = '', answer = '';
    for await (const chunk of response.body.pipeThrough(new TextDecoderStream())) {
      const lines = (pending + chunk).split('\n');
      pending = lines.pop();
      for (const line of lines) {
        if (!line.startsWith('data:') || line.slice(5).trim() === '[DONE]') continue;
        const parts = JSON.parse(line.slice(5)).candidates?.[0]?.content?.parts || [];
        for (const part of parts) {
          if (!part.text || part.thought) continue;
          answer += part.text;
          res.write(JSON.stringify({delta:part.text}) + '\n');
        }
      }
    }
    if (answer.trim()) return res.end(JSON.stringify({answer, engine:'Gemini', citations:[]}) + '\n');
  } catch {
    // Keep upstream diagnostics and credentials out of client responses.
  }
  if (!res.headersSent) res.status(502);
  res.end();
}
