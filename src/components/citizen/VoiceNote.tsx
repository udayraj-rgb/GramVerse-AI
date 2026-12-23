import React, { useEffect, useRef, useState } from 'react';
import { Mic, Square } from 'lucide-react';

export function VoiceNote({value, change, onBusy}: {
  value?: string; change: (value?: string) => void; onBusy: (busy: boolean) => void;
}) {
  const recorder = useRef<MediaRecorder | null>(null);
  const timeout = useRef<number>();
  const mounted = useRef(false);
  const [recording, setRecording] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      clearTimeout(timeout.current);
      recorder.current?.stream.getTracks().forEach(track => track.stop());
    };
  }, []);

  async function start() {
    let stream: MediaStream | undefined;
    try {
      setError('');
      onBusy(true);
      const mimeType = ['audio/webm', 'audio/ogg', 'audio/mp4'].find(t => MediaRecorder.isTypeSupported(t));
      if (!mimeType) throw new Error();
      stream = await navigator.mediaDevices.getUserMedia({audio:true});
      if (!mounted.current) { stream.getTracks().forEach(t => t.stop()); return; }
      const rec = recorder.current = new MediaRecorder(stream, {mimeType, audioBitsPerSecond: 64000});
      const chunks: Blob[] = [];
      rec.ondataavailable = e => { if (e.data.size) chunks.push(e.data); };
      rec.onstop = () => {
        clearTimeout(timeout.current);
        rec.stream.getTracks().forEach(t => t.stop());
        if (!mounted.current) return;
        setRecording(false);
        const file = new Blob(chunks, {type:mimeType});
        if (!file.size || file.size > 2900000) {
          setError('Please record a shorter note.'); onBusy(false); return;
        }
        const reader = new FileReader();
        reader.onload = () => change(String(reader.result));
        reader.onloadend = () => onBusy(false);
        reader.readAsDataURL(file);
      };
      rec.start();
      setRecording(true);
      timeout.current = window.setTimeout(() => { if (rec.state === 'recording') rec.stop(); }, 60000);
    } catch {
      stream?.getTracks().forEach(t => t.stop());
      onBusy(false);
      setError('Voice notes need a supported browser and microphone permission.');
    }
  }

  return <div className="flex flex-wrap items-center gap-3 text-xs">
    <button type="button" className="inline-flex items-center gap-2 rounded-lg bg-emerald-50 px-3 py-2 font-semibold text-emerald-900"
      onClick={() => recording ? recorder.current?.stop() : start()}>
      {recording ? <><Square size={14}/> Stop recording</> : <><Mic size={14}/> Record voice note (60s)</>}
    </button>
    {value && <><audio aria-label="Voice note preview" className="h-9 max-w-full" src={value} controls />
      <button type="button" onClick={() => change()} className="text-rose-700">Remove note</button></>}
    {error && <span role="alert">{error}</span>}
  </div>;
}
