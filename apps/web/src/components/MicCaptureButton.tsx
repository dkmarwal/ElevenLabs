"use client";

import { useRef, useState } from "react";
import { Mic, Square } from "lucide-react";

interface MicCaptureButtonProps {
  onCaptured: (file: File) => void;
  onError?: (msg: string) => void;
  label?: string;
}

export function MicCaptureButton({
  onCaptured,
  onError,
  label = "Record audio",
}: MicCaptureButtonProps) {
  const [recording, setRecording] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const start = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const rec = new MediaRecorder(stream);
      const chunks: BlobPart[] = [];
      rec.ondataavailable = (e) => {
        if (e.data.size > 0) chunks.push(e.data);
      };
      rec.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(chunks, { type: rec.mimeType || "audio/webm" });
        onCaptured(new File([blob], `mic-${Date.now()}.webm`, { type: blob.type }));
      };
      recorderRef.current = rec;
      rec.start();
      setRecording(true);
      setSeconds(0);
      timerRef.current = setInterval(() => setSeconds((s) => s + 1), 1000);
    } catch {
      onError?.("Microphone permission denied or unavailable.");
    }
  };

  const stop = () => {
    if (timerRef.current) clearInterval(timerRef.current);
    recorderRef.current?.stop();
    setRecording(false);
  };

  if (recording) {
    return (
      <button
        type="button"
        onClick={stop}
        className="inline-flex items-center gap-2 rounded-xl bg-rose-500 px-4 py-2 text-xs font-semibold text-white"
      >
        <Square className="h-3.5 w-3.5" />
        <span>Stop Recording ({seconds}s)</span>
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={start}
      className="inline-flex items-center gap-2 rounded-xl border border-indigo-500/40 bg-indigo-500/15 px-4 py-2 text-xs font-medium text-indigo-200 hover:bg-indigo-500/25"
    >
      <Mic className="h-4 w-4" />
      <span>{label}</span>
    </button>
  );
}
