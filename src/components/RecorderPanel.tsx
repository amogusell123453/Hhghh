import { useEffect, useRef, useState } from 'react';
import { Mic, Play, Plus, RefreshCw, Square, Upload } from 'lucide-react';
import { formatDuration } from '../audio/musicTheory';
import { soundEngine } from '../audio/soundEngine';
import { computeWaveformPeaks } from '../audio/wavEncoder';

interface RecorderPanelProps {
  selectedTrackName: string;
  canAddTrack: boolean;
  onSaveAsNewTrack: (name: string, blob: Blob, buffer: AudioBuffer) => void;
  onReplaceSelectedTrack: (name: string, blob: Blob, buffer: AudioBuffer) => void;
}

export function RecorderPanel({
  selectedTrackName,
  canAddTrack,
  onSaveAsNewTrack,
  onReplaceSelectedTrack,
}: RecorderPanelProps) {
  const [isRecording, setIsRecording] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [meterBars, setMeterBars] = useState<number[]>(() =>
    Array.from({ length: 32 }, () => 0.08)
  );
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [pendingBlob, setPendingBlob] = useState<Blob | null>(null);
  const [pendingBuffer, setPendingBuffer] = useState<AudioBuffer | null>(null);
  const [pendingPeaks, setPendingPeaks] = useState<number[]>([]);
  const [clipName, setClipName] = useState('Мій запис');
  const [isDecoding, setIsDecoding] = useState(false);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<number | null>(null);
  const rafRef = useRef<number | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const micSourceRef = useRef<MediaStreamAudioSourceNode | null>(null);
  const startTimeRef = useRef<number>(0);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const stopTracks = () => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (rafRef.current !== null) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (micSourceRef.current) {
      try {
        micSourceRef.current.disconnect();
      } catch {
        // Ignore already disconnected node
      }
      micSourceRef.current = null;
    }
    if (streamRef.current) {
      for (const t of streamRef.current.getTracks()) {
        t.stop();
      }
      streamRef.current = null;
    }
  };

  useEffect(() => {
    return () => {
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        mediaRecorderRef.current.stop();
      }
      stopTracks();
    };
  }, []);

  const handleDecodedClip = (name: string, blob: Blob, buffer: AudioBuffer) => {
    setPendingBlob(blob);
    setPendingBuffer(buffer);
    setPendingPeaks(computeWaveformPeaks(buffer.getChannelData(0), 64));
    setClipName(name.slice(0, 28));
    setErrorMsg(null);
  };

  const startRecording = async () => {
    setErrorMsg(null);
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setErrorMsg(
        'Цей браузер не підтримує запис з мікрофона. Завантажте готовий аудіофайл нижче.'
      );
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      const ctx = soundEngine.ensureContext();
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 64;
      analyserRef.current = analyser;
      const micSource = ctx.createMediaStreamSource(stream);
      micSource.connect(analyser);
      micSourceRef.current = micSource;

      const mimeType = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
        ? 'audio/webm;codecs=opus'
        : MediaRecorder.isTypeSupported('audio/webm')
          ? 'audio/webm'
          : '';
      const recorder = mimeType
        ? new MediaRecorder(stream, { mimeType })
        : new MediaRecorder(stream);

      chunksRef.current = [];
      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) chunksRef.current.push(event.data);
      };

      recorder.onstop = async () => {
        stopTracks();
        setIsRecording(false);
        const type = recorder.mimeType || 'audio/webm';
        const blob = new Blob(chunksRef.current, { type });
        if (blob.size < 200) {
          setErrorMsg('Запис вийшов занадто коротким. Спробуйте ще раз.');
          return;
        }
        setIsDecoding(true);
        try {
          const decoded = await soundEngine.decodeAudioBlob(blob);
          handleDecodedClip('Мій голос', blob, decoded);
        } catch {
          setErrorMsg(
            'Не вдалося обробити аудіозапис. Спробуйте інший формат або завантажте WAV/MP3.'
          );
        } finally {
          setIsDecoding(false);
        }
      };

      mediaRecorderRef.current = recorder;
      recorder.start();
      setIsRecording(true);
      setElapsedSec(0);
      startTimeRef.current = performance.now();

      timerRef.current = window.setInterval(() => {
        const secs = (performance.now() - startTimeRef.current) / 1000;
        setElapsedSec(secs);
        if (secs >= 10) {
          stopRecording();
        }
      }, 100);

      const freqData = new Uint8Array(analyser.frequencyBinCount);
      const tick = () => {
        if (!analyserRef.current) return;
        analyserRef.current.getByteFrequencyData(freqData);
        const bars = Array.from({ length: 32 }, (_, i) => {
          const val = freqData[i % freqData.length] ?? 0;
          return Math.max(0.08, Math.min(1, val / 220));
        });
        setMeterBars(bars);
        rafRef.current = window.requestAnimationFrame(tick);
      };
      tick();
    } catch {
      stopTracks();
      setIsRecording(false);
      setErrorMsg(
        'Немає доступу до мікрофона. Дозвольте мікрофон у браузері або завантажте аудіофайл.'
      );
    }
  };

  const stopRecording = () => {
    const rec = mediaRecorderRef.current;
    if (rec && rec.state !== 'inactive') {
      rec.stop();
    } else {
      stopTracks();
      setIsRecording(false);
    }
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setErrorMsg(null);
    setIsDecoding(true);
    try {
      const decoded = await soundEngine.decodeAudioBlob(file);
      const baseName = file.name.replace(/\.[^.]+$/, '') || 'Мій файл';
      handleDecodedClip(baseName, file, decoded);
    } catch {
      setErrorMsg('Не вдалося відкрити цей файл. Спробуйте WAV, MP3, OGG або M4A.');
    } finally {
      setIsDecoding(false);
    }
  };

  const previewPending = () => {
    if (!pendingBuffer) return;
    const ctx = soundEngine.ensureContext();
    const src = ctx.createBufferSource();
    src.buffer = pendingBuffer;
    src.connect(ctx.destination);
    src.start();
  };

  return (
    <div className="flex flex-1 flex-col rounded-xl border border-[#353B46] bg-[#242830]">
      <div className="border-b border-[#343A45] bg-[#2B303A] px-5 py-3 rounded-t-xl">
        <h2 className="text-sm font-semibold text-[#EDF1F7]">
          Запис власного звуку
        </h2>
        <p className="mt-0.5 text-xs text-[#9AA3B2]">
          Запишіть голос або звук до 10 секунд, або завантажте файл — потім піднімайте ноти, ріжте та додавайте ефекти.
        </p>
      </div>

      <div className="flex flex-col gap-5 p-5">
        {/* Live Meter / LCD Screen */}
        <div className="flex h-32 flex-col items-center justify-center gap-3 rounded-lg border border-[#323843] bg-[#14171B] px-4">
          <div className="flex h-14 w-full max-w-md items-end justify-center gap-[4px]">
            {(isRecording ? meterBars : pendingPeaks.length > 0 ? pendingPeaks.slice(0, 32) : meterBars).map(
              (lvl, i) => (
                <span
                  key={i}
                  aria-hidden="true"
                  className={`w-1.5 rounded-full transition-all duration-75 ${
                    isRecording
                      ? 'bg-[#E55B5B]'
                      : pendingBuffer
                        ? 'bg-[#FF9E44]'
                        : 'bg-[#363D4A]'
                  }`}
                  style={{ height: `${Math.max(10, Math.round(lvl * 100))}%` }}
                />
              )
            )}
          </div>
          <p className="font-mono text-xs tabular-nums text-[#A6B0C0]">
            {isRecording
              ? `REC · ${formatDuration(elapsedSec)} / 10.0 с`
              : isDecoding
                ? 'Обробка звуку...'
                : pendingBuffer
                  ? `Готово: ${formatDuration(pendingBuffer.duration)}`
                  : 'Натисніть «Почати запис» або виберіть файл'}
          </p>
        </div>

        {/* Main Controls */}
        <div className="flex flex-wrap items-center gap-3">
          {!isRecording ? (
            <button
              type="button"
              onClick={() => void startRecording()}
              className="inline-flex h-11 items-center gap-2 whitespace-nowrap rounded-lg bg-[#D64949] px-5 text-sm font-semibold text-white transition-colors hover:bg-[#E05C5C] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#FF8C24]"
            >
              <Mic className="h-4 w-4" />
              Почати запис
            </button>
          ) : (
            <button
              type="button"
              onClick={stopRecording}
              className="inline-flex h-11 items-center gap-2 whitespace-nowrap rounded-lg border border-[#FF8C24] bg-[#FF8C24] px-5 text-sm font-semibold text-[#14171B] transition-colors hover:bg-[#FFA04A] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#FF8C24]"
            >
              <Square className="h-4 w-4 fill-current" />
              Зупинити запис
            </button>
          )}

          <input
            ref={fileInputRef}
            type="file"
            accept="audio/*"
            onChange={(e) => void handleFileUpload(e)}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex h-11 items-center gap-2 whitespace-nowrap rounded-lg border border-[#3F4756] bg-[#1C2026] px-4 text-sm font-medium text-[#E6EAF0] transition-colors hover:border-[#FF8C24] hover:text-[#FF9E44] focus-visible:outline-2 focus-visible:outline-[#FF8C24]"
          >
            <Upload className="h-4 w-4" />
            Завантажити аудіофайл
          </button>
        </div>

        {/* Error state */}
        {errorMsg && (
          <div
            role="alert"
            className="rounded-lg border border-[#6E3436] bg-[#2D1B1C] px-4 py-3 text-xs text-[#F7B2B2]"
          >
            {errorMsg}
          </div>
        )}

        {/* Ready Clip Save Controls */}
        {pendingBlob && pendingBuffer && (
          <div className="flex flex-col gap-3 rounded-lg border border-[#3A414E] bg-[#1B1F25] p-4">
            <div className="flex flex-wrap items-end gap-3">
              <label className="flex min-w-[200px] flex-1 flex-col gap-1 text-xs font-medium text-[#9AA3B2]">
                Назва вашого звуку
                <input
                  type="text"
                  value={clipName}
                  maxLength={28}
                  onChange={(e) => setClipName(e.target.value)}
                  className="h-10 rounded-lg border border-[#3C4352] bg-[#14171B] px-3 text-sm text-[#EDF1F7] focus:border-[#FF8C24] focus:outline-none"
                />
              </label>

              <button
                type="button"
                onClick={previewPending}
                className="inline-flex h-10 items-center gap-1.5 whitespace-nowrap rounded-lg border border-[#3C4352] bg-[#262B34] px-4 text-sm font-medium text-[#EDF1F7] hover:border-[#FF8C24] focus-visible:outline-2 focus-visible:outline-[#FF8C24]"
              >
                <Play className="h-3.5 w-3.5 fill-current" />
                Прослухати
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={!canAddTrack}
                onClick={() => {
                  onSaveAsNewTrack(clipName, pendingBlob, pendingBuffer);
                  setPendingBlob(null);
                  setPendingBuffer(null);
                  setPendingPeaks([]);
                }}
                className="inline-flex h-10 items-center gap-1.5 whitespace-nowrap rounded-lg bg-[#FF8C24] px-4 text-xs font-semibold text-[#14171B] transition-colors hover:bg-[#FFA04A] disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-[#FF8C24]"
              >
                <Plus className="h-3.5 w-3.5" />
                Додати новим каналом
              </button>

              <button
                type="button"
                onClick={() => {
                  onReplaceSelectedTrack(clipName, pendingBlob, pendingBuffer);
                  setPendingBlob(null);
                  setPendingBuffer(null);
                  setPendingPeaks([]);
                }}
                className="inline-flex h-10 items-center gap-1.5 whitespace-nowrap rounded-lg border border-[#3C4352] bg-[#262B34] px-4 text-xs font-medium text-[#E6EAF0] transition-colors hover:border-[#FF8C24] hover:text-[#FF9E44] focus-visible:outline-2 focus-visible:outline-[#FF8C24]"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Замінити «{selectedTrackName}»
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
