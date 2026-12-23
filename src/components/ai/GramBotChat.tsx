import React, { useState, useEffect, useRef } from 'react';
import { ChatMessage, Village } from '../../types';
import { buildComplaint } from '../../services/complaintSubmission';
import { complaintGuide, type ComplaintDraft, type Guide } from '../../services/complaintGuide';
import { PortalError } from '../../services/apiService';
import { browserAnswer } from '../../services/browserChat';
import { storageService, sharedPortal } from '../../services/storageService';
import { Bot, Send, User, Sparkles, BookOpen, Mic, Plus, History, Trash2, Volume2, Square } from 'lucide-react';

const hosted = import.meta.env.PROD && location.protocol === 'https:' && !import.meta.env.VITE_API_BASE_URL;

const INITIAL_MESSAGES: ChatMessage[] = [
  {
    id: 'msg_01',
    sender: 'assistant',
    text: "Namaste! How can I help? Ask about this village, draft a grievance or ask a general question. You can write in Hindi, English or Hinglish.",
    timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
  }
];

const SUGGESTED_PROMPTS = [
  "How many complaints are pending?",
  "Which road is in the worst condition?",
  "How many households have tap water?",
  "Which documents are required for PM-KISAN?",
  "What is the surveyed population?"
];

interface Thread { id: string; messages: ChatMessage[] }

function readHistory(key: string): Thread[] {
  try {
    const data = JSON.parse(localStorage.getItem(key) || '[]');
    return Array.isArray(data) ? data.filter(t => Array.isArray(t?.messages)) : [];
  } catch { return []; }
}

const clock = () => new Date().toLocaleTimeString([], {hour: '2-digit', minute: '2-digit'});

export const GramBotChat = ({ village, onDraft }: { village: Village; onDraft?: (draft: ComplaintDraft) => void }) => {
  const session = storageService.getAuthSession();
  const key = ['grambot.v1', storageService.isLive() ? 'server' : 'browser', session?.role, session?.user.id, village.id].join(':');
  const [threads, setThreads] = useState<Thread[]>(() => readHistory(key));
  const saving = useRef(false);
  const [submitting, setSubmitting] = useState(false);
  const [guide, setGuide] = useState<Guide>();
  const [active, setActive] = useState(threads[0]?.id || '');
  const [showHistory, setShowHistory] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>(threads[0]?.messages || INITIAL_MESSAGES);
  const [storageError, setStorageError] = useState(false);
  const [speaking, setSpeaking] = useState('');
  const recognition = useRef<any>(null);
  const controller = useRef<AbortController | null>(null);
  const [connection, setConnection] = useState<{token: string; villageId: string}>();
  const connected = storageService.isLive() || !!connection;
  const bottom = useRef<HTMLDivElement>(null);
  const [voiceError, setVoiceError] = useState('');
  const [lang, setLang] = useState('en-IN');
  const [inputText, setInputText] = useState('');
  const [isTyping, setIsTyping] = useState(false);
  const [isRecordingVoice, setIsRecordingVoice] = useState(false);

  useEffect(() => { bottom.current?.scrollIntoView({block:'nearest'}); }, [messages, isTyping]);
  useEffect(() => () => {
    recognition.current?.abort();
    controller.current?.abort();
    window.speechSynthesis?.cancel();
  }, []);

  function save(next: Thread[]) {
    setThreads(next);
    try {
      // Sensitive register answers stay in memory only.
      localStorage.setItem(key, JSON.stringify(next.map(t => ({
        ...t, messages: t.messages.filter(m => !m.private)
      })).filter(t => t.messages.length > 1)));
      setStorageError(false);
    } catch { setStorageError(true); }
  }

  function open(thread?: Thread) {
    if (saving.current) return;
    setGuide(undefined);
    controller.current?.abort();
    controller.current = null;
    recognition.current?.abort();
    window.speechSynthesis?.cancel();
    setSpeaking('');
    setActive(thread?.id || '');
    setMessages(thread?.messages || INITIAL_MESSAGES);
    setInputText('');
    setIsTyping(false);
    setShowHistory(false);
    setVoiceError('');
  }

  function remove(id: string) {
    if (!window.confirm('Delete this conversation from this browser?')) return;
    const next = threads.filter(t => t.id !== id);
    save(next);
    if (active === id) open(next[0]);
  }

  function speak(msg: ChatMessage) {
    if (!window.speechSynthesis) { setVoiceError('Read-aloud is unavailable in this browser.'); return; }
    window.speechSynthesis.cancel();
    if (speaking === msg.id) { setSpeaking(''); return; }
    const utterance = new SpeechSynthesisUtterance(msg.text);
    utterance.lang = /[\u0900-\u097f]/.test(msg.text) ? 'hi-IN' : 'en-IN';
    utterance.onend = utterance.onerror = () => setSpeaking(prev => prev === msg.id ? '' : prev);
    setSpeaking(msg.id);
    window.speechSynthesis.speak(utterance);
  }

  const guideText = (en: string, hi: string, roman: string) =>
    guide?.language === 'hi' ? hi : guide?.language === 'hinglish' ? roman : en;

  async function submitDraft() {
    if (!onDraft || guide?.step !== 'review' || saving.current || isTyping ||
        storageService.getAuthSession()?.role !== 'citizen') return;
    const {title, description, category, landmark} = guide.draft;
    if (!title?.trim() || !description.trim() || !category || !landmark?.trim()) return;
    saving.current = true;
    setSubmitting(true);
    setVoiceError('');
    const server = storageService.isLive();
    try {
      const complaint = buildComplaint(village, {title, description, category, landmark});
      if (await storageService.addComplaint(complaint) === false) throw new Error('Save unconfirmed');
      const receipt = server
        ? sharedPortal ? guideText('Submitted to the Panchayat.', 'पंचायत में जमा हुई।', 'Panchayat mein submit ho gayi.') : guideText('Submitted to the demo server.', 'डेमो सर्वर पर शिकायत जमा हुई।', 'Demo server par complaint submit ho gayi.')
        : guideText('Saved in this browser only.', 'शिकायत सिर्फ़ इस ब्राउज़र में दर्ज हुई।', 'Complaint sirf is browser mein save hui hai.');
      const track = guideText('View it in Track Complaints.', 'इसे Track Complaints में देखें।', 'Status Track Complaints mein dekhein.');
      setMessages(prev => [...prev, {id:'receipt-' + Date.now(), sender:'assistant', private:true,
        text:receipt + ' #' + complaint.id + ' · ' + village.name + '\n' + track, timestamp:clock()}]);
      setGuide(undefined);
      setInputText('');
    } catch {
      setVoiceError(guideText('Could not confirm submission. Check Track Complaints before retrying.',
        'पुष्टि नहीं हो सकी। फिर कोशिश करने से पहले Track Complaints देखें।',
        'Confirmation nahi mili. Dobara try karne se pehle Track Complaints check karein.'));
    } finally {
      saving.current = false;
      setSubmitting(false);
    }
  }

  const handleSend = async (textToSend?: string) => {
    const query = (textToSend || inputText).trim();
    if (isTyping || saving.current || !query) return;
    const seq = String(Date.now());
    const id = active || seq;
    const userMsg: ChatMessage = {id: 'user-' + seq, sender:'user', text:query, timestamp:clock()};
    const bot: ChatMessage = {id:'bot-' + seq, sender:'assistant', text:'', timestamp:clock()};
    const reply = onDraft && complaintGuide(query, guide);
    if (reply) {
      if (reply.open) {
        onDraft?.(reply.open);
        return;
      }
      setGuide(reply.guide);
      setMessages([...messages, {...userMsg, private:true}, {...bot, text:reply.text, private:true, engine:'Complaint guide'}]);
      setInputText('');
      setVoiceError('');
      return;
    }
    const initial = [...messages, userMsg];
    const current = new AbortController();
    controller.current = current;
    const timer = window.setTimeout(() => current.abort(), 65000);
    setMessages(initial);
    setInputText('');
    setIsTyping(true);
    setVoiceError('');
    // Keep older browser-only exchanges on-device when reconnecting.
    const turns = messages.slice(1).filter((m, i, all) => !m.private && !m.notice &&
      m.engine !== 'Browser records' && all[i + 1]?.engine !== 'Browser records').slice(-16)
      .map(m => ({sender:m.sender, text:m.text.slice(0, 6000)}));
    let partial = '';
    try {
      const live = storageService.isLive();
      const link = live || hosted ? undefined : connection ?? await storageService.connectChat(village, current.signal).catch(() => undefined);
      current.signal.throwIfAborted();
      if (link) setConnection(link);
      const progress = (delta: string) => {
        partial += delta;
        if (!current.signal.aborted) setMessages([...initial, {...bot, text:partial, engine:'Gemini'}]);
      };
      let result;
      if (live || link) {
        result = await storageService.streamChat({villageId:link?.villageId ?? village.id, message:query, turns, stream:true}, current.signal, progress, link?.token);
      } else {
        const history = turns.filter(t => t.sender === 'user').map(t => t.text);
        result = browserAnswer(village, query, history);
        if (hosted && navigator.onLine) {
          try {
            const records = await storageService.villageAnswer(village.name, query, turns, current.signal, progress)
              .catch(() => undefined);
            current.signal.throwIfAborted();
            if (records) result = records;
            else if (!result.citations.length && !/complaint|grievance #|household list|#\d+|\bticket\b/i.test(query)) {
              result = await storageService.hostedChat(query, turns, current.signal, progress);
            } else if (records === undefined) {
              result = {...result, notice: 'Village server unavailable. Using browser records.'};
            }
          } catch (err) {
            current.signal.throwIfAborted();
            const notice = err instanceof PortalError && err.status === 429
              ? 'Chat limit reached. Try again in a minute.' : 'Gemini is unavailable. Using browser records.';
            result = {...result, notice};
          }
        }
      }
      if (current.signal.aborted) return;
      const localOnly = result.private || (!live && !link && !['Gemini', 'FastAPI · Demo records'].includes(result.engine));
      const complete = [...messages, {...userMsg, private:localOnly}, {...bot, text:result.answer,
        citations:result.citations, engine:result.engine, private:localOnly, notice:result.notice}];
      setActive(id);
      setMessages(complete);
      save([{id, messages:complete}, ...threads.filter(t => t.id !== id)].slice(0,30));
    } catch {
      if (controller.current !== current) return;
      setConnection(undefined);
      setMessages(messages);
      setInputText(query);
      setVoiceError(current.signal.aborted ? 'Reply stopped. Your question is ready to edit.' : 'Connection interrupted. Please try again.');
    } finally {
      clearTimeout(timer);
      if (controller.current === current) { controller.current = null; setIsTyping(false); }
    }
  };

  const toggleVoice = () => {
    if (isRecordingVoice) { recognition.current?.stop(); return; }
    const Speech = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!Speech) { setVoiceError('Speech input unavailable in this browser. Please type your question.'); return; }
    const mic = recognition.current = new Speech();
    mic.lang = lang;
    mic.onresult = (e: any) => setInputText(e.results[0][0].transcript);
    mic.onend = () => setIsRecordingVoice(false);
    mic.onerror = () => { setVoiceError('Could not hear you. Check microphone access and try again.'); setIsRecordingVoice(false); };
    setVoiceError('');
    try { mic.start(); setIsRecordingVoice(true); } catch { mic.onerror(); }
  };

  return (
    <div className="relative flex flex-col h-[72dvh] md:h-[700px] bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
      {/* Chat Header */}
      <div className="px-5 py-3.5 bg-gradient-to-r from-emerald-800 via-emerald-700 to-teal-800 text-white flex items-center justify-between shadow-xs">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl overflow-hidden border border-white/20 shadow-inner bg-[#17232b] shrink-0">
            <img src="/emblem.png" alt="GramBot AI" className="w-full h-full object-cover" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h3 className="font-bold text-sm tracking-wide">GramBot AI</h3>
              <span className="text-[10px] font-semibold bg-emerald-500/30 text-emerald-200 px-2 py-0.5 rounded-full border border-emerald-400/30">
                {connected ? "Server records" : hosted ? "Demo records" : "Browser demo"}
              </span>
            </div>
            <p className="text-[11px] text-emerald-100/80">
              {village.name} · {isTyping ? "Replying…" : messages[messages.length-1]?.engine || "GramVerse"}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1">
          <button disabled={submitting} title="Chat history" aria-expanded={showHistory} onClick={() => setShowHistory(!showHistory)}
            className="rounded-lg p-2 hover:bg-white/15"><History size={17}/></button>
          <button disabled={submitting} title="New chat" onClick={() => open()}
            className="flex items-center gap-1 text-xs rounded-lg bg-white/15 p-2 hover:bg-white/25">
            <Plus size={16}/><span className="hidden sm:inline">New chat</span>
          </button>
        </div>
      </div>
      {showHistory && <div className="absolute z-10 top-[68px] right-2 w-[min(22rem,95%)] max-h-[70%] overflow-auto bg-white border rounded-xl p-3 shadow-lg">
        <h4 className="font-semibold text-sm">Recent chats · {village.name}</h4>
        <p className="text-[11px] text-slate-500 mb-2">Saved on this browser. Private register replies stay in memory.</p>
        {!threads.length && <p className="text-sm py-3">No saved conversations yet.</p>}
        {threads.map(t => <div key={t.id} className={'flex items-center rounded-lg ' + (active === t.id ? 'bg-emerald-50' : 'hover:bg-slate-50')}>
          <button className="text-left text-xs truncate p-2 flex-1" onClick={() => open(t)}>{t.messages[1]?.text || 'Conversation'}</button>
          <button title="Delete chat" className="text-slate-500 hover:text-rose-600 p-2" onClick={() => remove(t.id)}><Trash2 size={15}/></button>
        </div>)}
      </div>}
      {storageError && <p role="alert" className="text-xs p-2 text-rose-700">Browser storage unavailable. Changes are in memory only.</p>}

      {/* Suggested Quick Questions */}
      <div className="px-4 py-2 bg-slate-50 border-b border-slate-100 flex items-center gap-2 overflow-x-auto no-scrollbar">
        <span className="text-[11px] font-semibold text-slate-500 whitespace-nowrap flex items-center gap-1">
          <Sparkles className="w-3 h-3 text-emerald-600" /> Suggested:
        </span>
        {onDraft && !guide && <button type="button" disabled={isTyping} onClick={() => handleSend('File a complaint')}
          className="text-[11px] bg-emerald-700 text-white px-3 py-1 rounded-full whitespace-nowrap">File a complaint</button>}
        {guide && <span className="text-xs text-slate-600">Complaint draft · Only you can submit</span>}
        {!guide && SUGGESTED_PROMPTS.map((prompt, idx) => (
          <button
            key={idx}
            onClick={() => handleSend(prompt)}
            className="text-[11px] bg-white hover:bg-emerald-50 text-slate-700 hover:text-emerald-800 px-2.5 py-1 rounded-full border border-slate-200 whitespace-nowrap transition shadow-2xs hover:border-emerald-200"
          >
            {prompt}
          </button>
        ))}
      </div>

      {/* Messages Scroll Area */}
      <div className="flex-1 p-4 overflow-y-auto space-y-4 bg-slate-50/50">
        {messages.map((msg, idx) => (
          <div
            key={msg.id}
            className={`flex items-start gap-2.5 max-w-[85%] ${
              msg.sender === 'user' ? 'ml-auto flex-row-reverse' : ''
            }`}
          >
            <div
              className={`w-7 h-7 rounded-xl flex items-center justify-center shrink-0 text-xs shadow-xs ${
                msg.sender === 'user'
                  ? 'bg-slate-900 text-white'
                  : 'bg-emerald-600 text-white'
              }`}
            >
              {msg.sender === 'user' ? <User className="w-3.5 h-3.5" /> : <Bot className="w-3.5 h-3.5" />}
            </div>

            <div className="min-w-0 space-y-2">
              <div
                className={`p-3.5 rounded-2xl text-xs leading-relaxed shadow-xs ${
                  msg.sender === 'user'
                    ? 'bg-slate-900 text-white rounded-tr-xs'
                    : 'bg-white text-slate-800 border border-slate-200 rounded-tl-xs'
                }`}
              >
                <div className="whitespace-pre-wrap break-words">{msg.text}</div>
                <div
                  className={`text-[9px] mt-1 text-right ${
                    msg.sender === 'user' ? 'text-slate-400' : 'text-slate-400'
                  }`}
                >
                  {msg.engine && <span className="mr-2">{msg.engine}</span>}{msg.timestamp}
                  {msg.sender === 'assistant' && !(isTyping && idx === messages.length - 1) &&
                    <button type="button" title={speaking === msg.id ? 'Stop reading' : 'Read aloud'} className="ml-2 text-emerald-700 align-middle" onClick={() => speak(msg)}>
                      {speaking === msg.id ? <Square size={14}/> : <Volume2 size={14}/>}
                    </button>}
                </div>
              </div>

              {msg.notice && <p className="text-amber-800 text-xs">{msg.notice}</p>}
              {guide && idx === messages.length - 1 && <div className="flex flex-wrap gap-2">
                {guide.step === 'review' && <>
                  <p className="w-full text-[11px] text-slate-600">{village.name} · {storageService.isLive()
                    ? sharedPortal ? 'GramVerse' : guideText('Demo server', 'डेमो सर्वर', 'Demo server')
                    : guideText('Saved only in this browser', 'सिर्फ़ इस ब्राउज़र में सेव होगा', 'Sirf is browser mein save hoga')}</p>
                  <button type="button" disabled={submitting} onClick={submitDraft}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 px-3 py-2 text-xs font-semibold text-white disabled:opacity-50">
                    <Send size={14}/>{submitting ? guideText('Saving…','दर्ज हो रहा है…','Save ho raha hai…')
                      : guideText('Submit grievance', 'शिकायत जमा करें', 'Shikayat submit karein')}
                  </button>
                </>}
                {guide.options.map((option, i) => <button key={option} type="button" disabled={submitting}
                  className={'rounded-xl px-3 py-2 text-xs font-medium ' + (i === 0 && !['category','review'].includes(guide.step)
                    ? 'bg-emerald-700 hover:bg-emerald-800 text-white'
                    : 'bg-white border border-slate-200 text-slate-800 hover:border-emerald-500')}
                  onClick={() => handleSend(option)}>{option}</button>)}
              </div>}
              {msg.sender === 'user' && onDraft && !isTyping && !guide && messages[idx + 1]?.engine !== 'Complaint guide' &&
                <button type="button" className="block ml-auto text-[11px] text-emerald-800 hover:underline" onClick={() => onDraft({description: msg.text})}>Use in grievance →</button>}
              {/* RAG Source Citations (as required by PDF) */}
              {msg.citations && msg.citations.length > 0 && (
                <div className="bg-emerald-50/70 border border-emerald-200/80 rounded-xl p-2.5 space-y-2 text-xs">
                  <div className="flex items-center gap-1.5 text-emerald-800 font-bold text-[11px]">
                    <BookOpen className="w-3.5 h-3.5 text-emerald-600" />
                    <span>Retrieved Knowledge Citations ({msg.citations.length})</span>
                  </div>

                  <div className="space-y-1.5">
                    {msg.citations.map((cite, cIdx) => (
                      <div
                        key={cIdx}
                        className="bg-white p-2 rounded-lg border border-emerald-100 text-[11px] space-y-1"
                      >
                        <div className="flex items-center justify-between text-slate-900 font-semibold">
                          <span>{cite.docTitle}</span>
                          <span className="text-[10px] text-emerald-700 bg-emerald-50 px-1.5 py-0.2 rounded font-mono">
                            {cite.id}
                          </span>
                        </div>
                        <div className="text-[10px] text-slate-500 italic">
                          Ref: {cite.sourceDoc}
                        </div>
                        <p className="text-slate-600 bg-slate-50 p-1.5 rounded border border-slate-100">
                          &ldquo;{cite.excerpt}&rdquo;
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        ))}

        {isTyping && messages[messages.length-1]?.sender === 'user' && (
          <div className="flex items-center gap-2 text-slate-500 text-xs bg-white p-3 rounded-2xl border border-slate-200 max-w-xs shadow-xs">
            <Bot className="w-4 h-4 text-emerald-600 animate-spin" />
            <span>GramBot is thinking…</span>
          </div>
        )}
        <div ref={bottom} />
      </div>
      {voiceError && <p role="status" className="text-xs px-3 text-amber-800">{voiceError}</p>}
      {isRecordingVoice && (
        <div className="bg-rose-50 border-t border-rose-200 px-4 py-2 flex items-center justify-between text-xs text-rose-800 animate-pulse">
          <div className="flex items-center gap-2">
            <span className="w-2.5 h-2.5 rounded-full bg-rose-600"></span>
            <span>Listening… Speak your question.</span>
          </div>
          <span className="font-mono text-[10px]">Recording...</span>
        </div>
      )}

      <div className="text-[10px] text-slate-500 px-3 pt-1">
        {guide ? 'Review your draft before submitting. Leaving the chat resets the guide.' : connected || hosted ? 'Gemini may process questions and recent chat. Avoid personal details.' : 'GramBot retries the server with each message. Start the backend for Gemini. Avoid personal details.'}
      </div>
      {/* Input bar */}
      <form
        onSubmit={e => {
          e.preventDefault();
          handleSend();
        }}
        className="p-3 bg-white border-t border-slate-200 flex items-center gap-2"
      >
        <select aria-label="Voice language" value={lang} onChange={e => setLang(e.target.value)} className="text-xs">
          <option value="en-IN">EN</option><option value="hi-IN">हिंदी</option>
        </select>
        <button
          type="button"
          onClick={toggleVoice}
          className={`p-2.5 rounded-xl border transition ${
            isRecordingVoice
              ? 'bg-rose-600 text-white border-rose-600 animate-bounce'
              : 'bg-slate-100 text-slate-600 hover:text-slate-900 hover:bg-slate-200 border-slate-200'
          }`}
          title="Speak your question"
        >
          <Mic className="w-4 h-4" />
        </button>

        <input
          type="text"
          disabled={submitting} maxLength={3000} value={inputText}
          onChange={e => setInputText(e.target.value)}
          placeholder="Ask GramBot…"
          className="min-w-0 flex-1 bg-slate-50 border border-slate-200 text-xs rounded-xl px-3.5 py-2.5 focus:outline-hidden focus:ring-2 focus:ring-emerald-500 text-slate-900"
        />

        {isTyping ? <button type="button" onClick={() => controller.current?.abort()} title="Stop reply"
          className="p-2.5 rounded-xl bg-slate-800 text-white"><Square size={15}/></button> :
        <button
          type="submit"
          disabled={submitting || isTyping || !inputText.trim()}
          className="p-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-40 text-white transition shadow-xs"
        >
          <Send className="w-4 h-4" />
        </button>}
      </form>
    </div>
  );
};
