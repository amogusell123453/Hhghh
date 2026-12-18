import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Download,
  Maximize2,
  Mic,
  Minimize2,
  Minus,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Square,
} from 'lucide-react';
import {
  clampBpm,
  stepDurationSeconds,
} from './audio/musicTheory';
import {
  deleteSampleBlob,
  loadSampleBlob,
  saveSampleBlob,
} from './audio/sampleStorage';
import { soundEngine } from './audio/soundEngine';
import {
  STORAGE_KEY,
  addTrackToProject,
  clampPatternLength,
  clearAllPatterns,
  clearTrackPattern,
  createCustomTrack,
  createDefaultProject,
  deserializeProject,
  fillTrackEveryNSteps,
  getPrimaryStepNote,
  getStepNoteOffsets,
  isTrackAudible,
  removeTrackFromProject,
  serializeProject,
  setStepNote,
  togglePianoRollNote,
  toggleTrackSolo,
  toggleTrackStep,
  updateTrackProps,
} from './audio/studioState';
import {
  MAX_TRACKS,
  type PatternLength,
  type StudioProject,
  type StudioView,
  type Track,
} from './audio/types';
import { computeWaveformPeaks, getBuiltInPreviewPeaks } from './audio/wavEncoder';
import { MixerPanel } from './components/MixerPanel';
import { PianoKeyboard } from './components/PianoKeyboard';
import { PianoRoll } from './components/PianoRoll';
import { RecorderPanel } from './components/RecorderPanel';
import { StepSequencer, type SelectedStep } from './components/StepSequencer';
import { TrackEditor } from './components/TrackEditor';

export default function App() {
  const [project, setProject] = useState<StudioProject>(() => {
    try {
      return deserializeProject(localStorage.getItem(STORAGE_KEY));
    } catch {
      return createDefaultProject();
    }
  });

  const [isPlaying, setIsPlaying] = useState(false);
  const [currentStep, setCurrentStep] = useState(0);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [exportNotice, setExportNotice] = useState<string | null>(null);
  const [audioVersion, setAudioVersion] = useState(0);
  const [outputLevel, setOutputLevel] = useState(0);
  const [selectedStep, setSelectedStep] = useState<SelectedStep | null>(null);

  const rootRef = useRef<HTMLDivElement | null>(null);
  const projectRef = useRef(project);
  projectRef.current = project;

  const stepRef = useRef(0);
  const timerRef = useRef<number | null>(null);
  const meterRafRef = useRef<number | null>(null);

  // Persist project metadata/patterns to localStorage
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, serializeProject(project));
    } catch {
      // Ignore storage quota issues
    }
  }, [project]);

  // Restore any custom recorded/uploaded audio clips from IndexedDB on load
  useEffect(() => {
    let active = true;
    const customTracks = project.tracks.filter((t) => t.source === 'custom');
    if (customTracks.length === 0) return;

    void (async () => {
      let loadedAny = false;
      for (const track of customTracks) {
        if (soundEngine.hasCustomBuffer(track.id)) continue;
        const blob = await loadSampleBlob(track.id);
        if (blob && active) {
          try {
            const decoded = await soundEngine.decodeAudioBlob(blob);
            if (active) {
              soundEngine.setCustomBuffer(track.id, decoded);
              loadedAny = true;
            }
          } catch {
            // Skip corrupt blob
          }
        }
      }
      if (loadedAny && active) setAudioVersion((v) => v + 1);
    })();

    return () => {
      active = false;
    };
    // Only hydrate on initial mount
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Live master peak meter while playing
  useEffect(() => {
    if (!isPlaying) {
      if (meterRafRef.current !== null) {
        window.cancelAnimationFrame(meterRafRef.current);
        meterRafRef.current = null;
      }
      setOutputLevel(0);
      return;
    }

    let last = 0;
    const tick = (now: number) => {
      if (now - last >= 50) {
        last = now;
        setOutputLevel(soundEngine.getOutputLevel());
      }
      meterRafRef.current = window.requestAnimationFrame(tick);
    };
    meterRafRef.current = window.requestAnimationFrame(tick);

    return () => {
      if (meterRafRef.current !== null) {
        window.cancelAnimationFrame(meterRafRef.current);
        meterRafRef.current = null;
      }
    };
  }, [isPlaying]);

  // Track native fullscreen changes
  useEffect(() => {
    const onFsChange = () => {
      if (!document.fullscreenElement) {
        setIsFullscreen((prev) => (prev ? false : prev));
      } else {
        setIsFullscreen(true);
      }
    };
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !document.fullscreenElement) {
        setIsFullscreen(false);
      }
    };
    document.addEventListener('fullscreenchange', onFsChange);
    window.addEventListener('keydown', onEsc);
    return () => {
      document.removeEventListener('fullscreenchange', onFsChange);
      window.removeEventListener('keydown', onEsc);
    };
  }, []);

  const toggleFullscreen = async () => {
    const next = !isFullscreen;
    if (next) {
      setIsFullscreen(true);
      try {
        if (document.documentElement.requestFullscreen) {
          await document.documentElement.requestFullscreen();
        }
      } catch {
        // Seamless CSS fullscreen fallback stays active in iframes / headless
      }
    } else {
      setIsFullscreen(false);
      try {
        if (document.fullscreenElement && document.exitFullscreen) {
          await document.exitFullscreen();
        }
      } catch {
        // Ignore exit error
      }
    }
  };

  // Playback scheduler
  const stopPlayback = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    setIsPlaying(false);
  }, []);

  const playStep = useCallback((stepIndex: number) => {
    const snap = projectRef.current;
    if (snap.metronomeEnabled && stepIndex % 4 === 0) {
      soundEngine.playMetronomeClick(stepIndex === 0);
    }
    for (const track of snap.tracks) {
      if (!isTrackAudible(track, snap.tracks)) continue;
      const offsets = getStepNoteOffsets(track, stepIndex);
      for (const offset of offsets) {
        soundEngine.playTrack(track, offset);
      }
    }
  }, []);

  const activePatternLength: PatternLength = clampPatternLength(project.patternLength);

  useEffect(() => {
    if (!isPlaying) {
      if (timerRef.current !== null) {
        window.clearInterval(timerRef.current);
        timerRef.current = null;
      }
      return;
    }

    const ms = Math.max(60, Math.round(stepDurationSeconds(project.bpm) * 1000));
    if (stepRef.current >= activePatternLength) stepRef.current = 0;
    playStep(stepRef.current);
    setCurrentStep(stepRef.current);

    timerRef.current = window.setInterval(() => {
      const len = clampPatternLength(projectRef.current.patternLength);
      stepRef.current = (stepRef.current + 1) % len;
      setCurrentStep(stepRef.current);
      playStep(stepRef.current);
    }, ms);

    return () => {
      if (timerRef.current !== null) {
        window.clearInterval(timerRef.current);
        timerRef.current = null;
      }
    };
  }, [isPlaying, project.bpm, activePatternLength, playStep]);

  const togglePlay = useCallback(() => {
    soundEngine.ensureContext();
    setIsPlaying((prev) => !prev);
  }, []);

  const handleStop = useCallback(() => {
    stopPlayback();
    stepRef.current = 0;
    setCurrentStep(0);
  }, [stopPlayback]);

  // Spacebar toggles play/pause
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code !== 'Space') return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'BUTTON' ||
          target.isContentEditable)
      ) {
        return;
      }
      e.preventDefault();
      togglePlay();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [togglePlay]);

  const selectedTrack =
    project.tracks.find((t) => t.id === project.selectedTrackId) ?? project.tracks[0];

  const selectedPeaks = useMemo(() => {
    void audioVersion;
    if (selectedTrack.source !== 'custom') {
      return getBuiltInPreviewPeaks(selectedTrack.source, 64);
    }
    const rawBuf = soundEngine.getRawBuffer(selectedTrack.id);
    if (rawBuf) {
      return computeWaveformPeaks(rawBuf.getChannelData(0), 64);
    }
    return getBuiltInPreviewPeaks('synth', 64);
  }, [selectedTrack, audioVersion]);

  const handleUpdateTrack = (trackId: string, patch: Partial<Track>, previewPitch = false) => {
    let previewRef: Track | null = null;
    setProject((prev) => ({
      ...prev,
      tracks: prev.tracks.map((t) => {
        if (t.id !== trackId) return t;
        const next = updateTrackProps(t, patch);
        if (previewPitch) previewRef = next;
        return next;
      }),
    }));
    if (previewRef) {
      soundEngine.playTrack(previewRef, 0);
    }
  };

  const handleUpdateSelectedTrack = (patch: Partial<Track>, previewPitch = false) => {
    handleUpdateTrack(selectedTrack.id, patch, previewPitch);
  };

  const handlePreviewTrack = useCallback((track: Track, noteOffset = 0) => {
    soundEngine.playTrack(track, noteOffset);
    setAudioVersion((v) => v + 1);
  }, []);

  const handleStepClick = (trackId: string, stepIndex: number) => {
    const targetTrack = project.tracks.find((t) => t.id === trackId);
    if (!targetTrack) return;

    const existingNote = getPrimaryStepNote(targetTrack, stepIndex);
    const isAlreadySelected =
      selectedStep?.trackId === trackId && selectedStep?.stepIndex === stepIndex;

    if (existingNote !== null && isAlreadySelected) {
      // Clicking the exact same already-selected lit step turns it OFF
      setProject((prev) => ({
        ...prev,
        selectedTrackId: trackId,
        tracks: prev.tracks.map((t) =>
          t.id === trackId ? toggleTrackStep(t, stepIndex) : t
        ),
      }));
      setSelectedStep(null);
      return;
    }

    if (existingNote === null) {
      // Clicking an empty step turns it ON, selects it for piano note editing, and plays it
      const nextTrack = setStepNote(targetTrack, stepIndex, 0);
      setProject((prev) => ({
        ...prev,
        selectedTrackId: trackId,
        tracks: prev.tracks.map((t) => (t.id === trackId ? nextTrack : t)),
      }));
      setSelectedStep({ trackId, stepIndex });
      soundEngine.playTrack(nextTrack, 0);
      return;
    }

    // Clicking a lit step that wasn't selected: select it so the piano immediately edits its note!
    setProject((prev) => ({
      ...prev,
      selectedTrackId: trackId,
    }));
    setSelectedStep({ trackId, stepIndex });
    soundEngine.playTrack(targetTrack, existingNote);
  };

  const handleStepClear = (trackId: string, stepIndex: number) => {
    setProject((prev) => ({
      ...prev,
      tracks: prev.tracks.map((t) => {
        if (t.id !== trackId) return t;
        const primary = getPrimaryStepNote(t, stepIndex);
        if (primary === null) return t;
        const nextSteps = [...t.steps];
        nextSteps[stepIndex] = false;
        const nextNotes = { ...t.notes };
        delete nextNotes[stepIndex];
        return { ...t, steps: nextSteps, notes: nextNotes };
      }),
    }));
    if (selectedStep?.trackId === trackId && selectedStep?.stepIndex === stepIndex) {
      setSelectedStep(null);
    }
  };

  const handlePianoPlayNote = useCallback(
    (midiOffset: number) => {
      const snap = projectRef.current;
      if (selectedStep) {
        const target = snap.tracks.find((t) => t.id === selectedStep.trackId);
        if (target) {
          const updated = setStepNote(target, selectedStep.stepIndex, midiOffset);
          setProject((prev) => ({
            ...prev,
            tracks: prev.tracks.map((t) => (t.id === target.id ? updated : t)),
          }));
          soundEngine.playTrack(updated, midiOffset);
          return;
        }
      }
      const active =
        snap.tracks.find((t) => t.id === snap.selectedTrackId) ?? snap.tracks[0];
      soundEngine.playTrack(active, midiOffset);
    },
    [selectedStep]
  );

  const handleTogglePianoRollNote = (stepIndex: number, midiOffset: number) => {
    setProject((prev) => ({
      ...prev,
      tracks: prev.tracks.map((t) =>
        t.id === selectedTrack.id ? togglePianoRollNote(t, stepIndex, midiOffset) : t
      ),
    }));
  };

  const handleToggleMute = (trackId: string) => {
    setProject((prev) => ({
      ...prev,
      tracks: prev.tracks.map((t) =>
        t.id === trackId ? { ...t, muted: !t.muted } : t
      ),
    }));
  };

  const handleToggleSolo = (trackId: string) => {
    setProject((prev) => ({
      ...prev,
      tracks: toggleTrackSolo(prev.tracks, trackId),
    }));
  };

  const handleChangePatternLength = (len: PatternLength) => {
    setProject((prev) => ({ ...prev, patternLength: len }));
    if (stepRef.current >= len) {
      stepRef.current = 0;
      setCurrentStep(0);
    }
    setSelectedStep((prev) => (prev && prev.stepIndex >= len ? null : prev));
  };

  const handleQuickFill = (trackId: string, interval: number) => {
    setProject((prev) => {
      const len = clampPatternLength(prev.patternLength);
      return {
        ...prev,
        tracks: prev.tracks.map((t) => {
          if (t.id !== trackId) return t;
          if (interval <= 0) return clearTrackPattern(t);
          return fillTrackEveryNSteps(t, interval, 0, len);
        }),
      };
    });
  };

  const handleSaveAsNewTrack = (name: string, blob: Blob, buffer: AudioBuffer) => {
    const id = `custom-${Date.now()}`;
    soundEngine.setCustomBuffer(id, buffer);
    void saveSampleBlob(id, blob);
    const track = createCustomTrack(id, name, buffer.duration, project.tracks.length);
    setProject((prev) => ({
      ...addTrackToProject(prev, track),
      activeView: 'sequencer',
    }));
    setAudioVersion((v) => v + 1);
  };

  const handleReplaceSelectedTrack = (name: string, blob: Blob, buffer: AudioBuffer) => {
    soundEngine.setCustomBuffer(selectedTrack.id, buffer);
    void saveSampleBlob(selectedTrack.id, blob);
    setProject((prev) => ({
      ...prev,
      activeView: 'sequencer',
      tracks: prev.tracks.map((t) =>
        t.id === selectedTrack.id
          ? updateTrackProps(t, {
              source: 'custom',
              name,
              durationSec: buffer.duration,
              trimStart: 0,
              trimEnd: 1,
              pitchSemitones: 0,
              reverse: false,
            })
          : t
      ),
    }));
    setAudioVersion((v) => v + 1);
  };

  const handleDeleteSelectedTrack = () => {
    soundEngine.removeCustomBuffer(selectedTrack.id);
    void deleteSampleBlob(selectedTrack.id);
    setProject((prev) => removeTrackFromProject(prev, selectedTrack.id));
  };

  const handleExportWav = async () => {
    setIsExporting(true);
    setExportNotice(null);
    try {
      const loops = clampPatternLength(project.patternLength) >= 64 ? 1 : 2;
      const wavBlob = await soundEngine.renderLoopToWav(project, loops);
      const url = URL.createObjectURL(wavBlob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `tonstudio-${project.bpm}bpm.wav`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1500);
      setExportNotice('WAV збережено');
      window.setTimeout(() => setExportNotice(null), 2600);
    } catch {
      setExportNotice('Помилка експорту');
    } finally {
      setIsExporting(false);
    }
  };

  const setActiveView = (view: StudioView) => {
    setProject((prev) => ({ ...prev, activeView: view }));
  };

  const navItems: Array<{ id: StudioView; label: string; shortLabel: string }> = [
    { id: 'sequencer', label: 'Channel Rack', shortLabel: 'Біт' },
    { id: 'pianoRoll', label: 'Piano Roll', shortLabel: 'Ноти' },
    { id: 'mixer', label: 'Mixer', shortLabel: 'Мікшер' },
    { id: 'record', label: 'Запис звуку', shortLabel: 'Запис' },
  ];

  const barNum = Math.floor(currentStep / 16) + 1;
  const beatNum = Math.floor((currentStep % 16) / 4) + 1;
  const subStepNum = (currentStep % 4) + 1;
  const positionText = `${String(barNum).padStart(2, '0')}:${String(beatNum).padStart(2, '0')}:${String(subStepNum).padStart(2, '0')}`;

  return (
    <div
      ref={rootRef}
      data-fullscreen={isFullscreen ? 'true' : 'false'}
      data-playing={isPlaying ? 'true' : 'false'}
      className={
        isFullscreen
          ? 'fixed inset-0 z-50 flex flex-col overflow-auto bg-[#1A1D23] text-[#E6EAF0]'
          : 'flex min-h-screen flex-col bg-[#1A1D23] text-[#E6EAF0]'
      }
    >
      <header className="sticky top-0 z-30 flex h-11 shrink-0 items-center justify-between gap-3 border-b border-[#343A45] bg-[#22262E] px-3 sm:gap-6 sm:px-4">
        <a
          href="#studio"
          onClick={(e) => {
            e.preventDefault();
            setActiveView('sequencer');
          }}
          className="whitespace-nowrap shrink-0 text-base font-bold tracking-tight text-[#EDF1F7] focus-visible:outline-2 focus-visible:outline-[#FF8C24]"
        >
          ТонСтудія
        </a>

        <nav
          aria-label="Режими студії"
          className="hidden items-center gap-3.5 md:flex lg:gap-5"
        >
          {navItems.map((item) => {
            const active = project.activeView === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveView(item.id)}
                aria-current={active ? 'page' : undefined}
                className={`relative whitespace-nowrap shrink-0 py-1 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-[#FF8C24] ${
                  active
                    ? 'text-[#FF9E44]'
                    : 'text-[#A2ACBD] hover:text-[#EDF1F7]'
                }`}
              >
                {item.label}
                {active && (
                  <span
                    aria-hidden="true"
                    className="absolute inset-x-0 -bottom-[10px] h-[2px] bg-[#FF8C24]"
                  />
                )}
              </button>
            );
          })}
        </nav>

        <button
          type="button"
          onClick={() => void toggleFullscreen()}
          aria-label={isFullscreen ? 'Вийти з повного екрана' : 'На весь екран'}
          aria-pressed={isFullscreen}
          className="inline-flex h-7 shrink-0 items-center gap-1 whitespace-nowrap rounded border border-[#424957] bg-[#2C313B] px-2.5 text-[11px] font-semibold text-[#EDF1F7] transition-colors hover:border-[#FF8C24] hover:text-[#FF9E44] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#FF8C24]"
        >
          {isFullscreen ? (
            <>
              <Minimize2 className="h-3 w-3" />
              <span>Згорнути</span>
            </>
          ) : (
            <>
              <Maximize2 className="h-3 w-3" />
              <span>На весь екран</span>
            </>
          )}
        </button>
      </header>

      <main
        id="studio"
        className={`mx-auto flex w-full flex-1 flex-col gap-2 p-2 sm:p-2.5 ${
          isFullscreen ? 'max-w-none' : 'max-w-[1600px]'
        }`}
      >
        {/* Mobile Mode Switcher */}
        <div
          role="tablist"
          aria-label="Режими студії для телефона"
          className="grid grid-cols-4 gap-1 rounded-xl border border-[#353B46] bg-[#22262E] p-1 md:hidden"
        >
          {navItems.map((item) => {
            const active = project.activeView === item.id;
            return (
              <button
                key={item.id}
                role="tab"
                type="button"
                aria-selected={active}
                onClick={() => setActiveView(item.id)}
                className={`whitespace-nowrap rounded-lg py-2 text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-[#FF8C24] ${
                  active
                    ? 'bg-[#FF8C24] text-[#14171B]'
                    : 'text-[#A2ACBD] hover:bg-[#2C313B] hover:text-white'
                }`}
              >
                {item.shortLabel}
              </button>
            );
          })}
        </div>

        <section
          aria-label="Керування відтворенням"
          className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#353B46] bg-[#242830] px-2.5 py-1.5"
        >
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={togglePlay}
              className={`inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded px-3 text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#FF8C24] ${
                isPlaying
                  ? 'bg-[#FF8C24] text-[#14171B] hover:bg-[#FFA04A]'
                  : 'border border-[#434B59] bg-[#2F3541] text-[#EDF1F7] hover:border-[#FF8C24]'
              }`}
            >
              {isPlaying ? (
                <>
                  <Pause className="h-3.5 w-3.5 fill-current" />
                  Пауза
                </>
              ) : (
                <>
                  <Play className="h-3.5 w-3.5 fill-current" />
                  Грати
                </>
              )}
            </button>

            <button
              type="button"
              onClick={handleStop}
              aria-label="Зупинити і повернути на початок"
              className="inline-flex h-8 w-8 items-center justify-center rounded border border-[#3C4352] bg-[#1C2026] text-[#CFD6E2] transition-colors hover:border-[#FF8C24] hover:text-white focus-visible:outline-2 focus-visible:outline-[#FF8C24]"
            >
              <Square className="h-3 w-3 fill-current" />
            </button>

            <button
              type="button"
              onClick={() => setActiveView('record')}
              className="inline-flex h-8 items-center gap-1 whitespace-nowrap rounded border border-[#A63A3A] bg-[#361E20] px-2.5 text-[11px] font-semibold text-[#F7A3A3] transition-colors hover:bg-[#D64949] hover:text-white focus-visible:outline-2 focus-visible:outline-[#FF8C24]"
            >
              <Mic className="h-3 w-3" />
              Записати
            </button>

            <div className="flex h-8 items-center gap-1 rounded border border-[#353C49] bg-[#14171B] px-1">
              <button
                type="button"
                onClick={() =>
                  setProject((p) => ({ ...p, bpm: clampBpm(p.bpm - 5) }))
                }
                aria-label="Зменшити темп"
                className="flex h-6 w-6 items-center justify-center rounded border border-[#2F3541] bg-[#22262E] text-[#CFD6E2] hover:border-[#FF8C24] hover:text-[#FF9E44] focus-visible:outline-2 focus-visible:outline-[#FF8C24]"
              >
                <Minus className="h-3 w-3" />
              </button>
              <div className="flex min-w-[66px] items-baseline justify-center gap-1 px-0.5">
                <span
                  data-testid="bpm-value"
                  className="font-mono text-sm font-semibold tabular-nums text-[#FF9E44]"
                >
                  {project.bpm}
                </span>
                <span className="text-[9px] font-medium text-[#8B95A7]">BPM</span>
              </div>
              <button
                type="button"
                onClick={() =>
                  setProject((p) => ({ ...p, bpm: clampBpm(p.bpm + 5) }))
                }
                aria-label="Збільшити темп"
                className="flex h-6 w-6 items-center justify-center rounded border border-[#2F3541] bg-[#22262E] text-[#CFD6E2] hover:border-[#FF8C24] hover:text-[#FF9E44] focus-visible:outline-2 focus-visible:outline-[#FF8C24]"
              >
                <Plus className="h-3 w-3" />
              </button>
            </div>

            <div className="hidden h-8 items-center rounded border border-[#353C49] bg-[#14171B] px-2.5 font-mono text-xs font-semibold tabular-nums text-[#9FD6A7] sm:flex">
              {positionText}
            </div>

            <button
              type="button"
              onClick={() =>
                setProject((p) => ({
                  ...p,
                  metronomeEnabled: !p.metronomeEnabled,
                }))
              }
              aria-pressed={Boolean(project.metronomeEnabled)}
              className={`inline-flex h-8 items-center whitespace-nowrap rounded border px-2.5 text-[11px] font-medium transition-colors focus-visible:outline-2 focus-visible:outline-[#FF8C24] ${
                project.metronomeEnabled
                  ? 'border-[#FF8C24] bg-[#FF8C24]/20 text-[#FFAE5E]'
                  : 'border-[#3C4352] bg-[#1C2026] text-[#9AA3B2] hover:border-[#5D6677] hover:text-white'
              }`}
            >
              Метроном
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <div
              aria-label="Рівень гучності"
              className="hidden h-6 w-24 items-center overflow-hidden rounded border border-[#353C49] bg-[#14171B] px-1 lg:flex"
            >
              <div
                className="h-2 rounded-sm transition-all duration-75"
                style={{
                  width: `${Math.round(outputLevel * 100)}%`,
                  background:
                    outputLevel > 0.8
                      ? '#E55B5B'
                      : outputLevel > 0.55
                        ? '#FF9E44'
                        : '#7CE08A',
                }}
              />
            </div>

            <span className="hidden font-mono text-[10px] tabular-nums text-[#8E98AA] xl:inline">
              Каналів {project.tracks.length}/{MAX_TRACKS}
            </span>

            <button
              type="button"
              onClick={() => setProject((p) => clearAllPatterns(p))}
              className="inline-flex h-8 items-center gap-1 whitespace-nowrap rounded border border-[#3C4352] bg-[#1C2026] px-2.5 text-[11px] font-medium text-[#CFD6E2] transition-colors hover:border-[#606A7E] hover:text-white focus-visible:outline-2 focus-visible:outline-[#FF8C24]"
            >
              <RotateCcw className="h-3 w-3" />
              Очистити
            </button>

            <button
              type="button"
              onClick={() => void handleExportWav()}
              disabled={isExporting}
              className="inline-flex h-8 items-center gap-1 whitespace-nowrap rounded border border-[#FF8C24]/70 bg-[#2E251B] px-2.5 text-[11px] font-semibold text-[#FFB266] transition-colors hover:bg-[#FF8C24] hover:text-[#14171B] disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-[#FF8C24]"
            >
              <Download className="h-3 w-3" />
              {isExporting ? 'Збереження...' : exportNotice ?? 'Зберегти WAV'}
            </button>
          </div>
        </section>

        <div className="grid flex-1 grid-cols-1 items-stretch gap-2.5 md:grid-cols-[minmax(0,1fr)_236px] lg:grid-cols-[minmax(0,1fr)_258px] xl:grid-cols-[minmax(0,1fr)_272px]">
          <div className="flex min-w-0 flex-col gap-2">
            {project.activeView === 'sequencer' && (
              <StepSequencer
                tracks={project.tracks}
                patternLength={activePatternLength}
                selectedTrackId={selectedTrack.id}
                selectedStep={selectedStep}
                currentStep={currentStep}
                isPlaying={isPlaying}
                canAddTrack={project.tracks.length < MAX_TRACKS}
                onChangePatternLength={handleChangePatternLength}
                onSelectTrack={(id) => {
                  setProject((p) => ({ ...p, selectedTrackId: id }));
                  setSelectedStep((prev) => (prev && prev.trackId !== id ? null : prev));
                }}
                onStepClick={handleStepClick}
                onStepClear={handleStepClear}
                onToggleMute={handleToggleMute}
                onToggleSolo={handleToggleSolo}
                onChangeVolume={(id, volume) =>
                  handleUpdateTrack(id, { volume })
                }
                onQuickFill={handleQuickFill}
                onPreviewTrack={(track) => handlePreviewTrack(track)}
                onOpenRecord={() => setActiveView('record')}
              />
            )}

            {project.activeView === 'pianoRoll' && (
              <PianoRoll
                track={selectedTrack}
                patternLength={activePatternLength}
                currentStep={currentStep}
                isPlaying={isPlaying}
                onChangePatternLength={handleChangePatternLength}
                onToggleNote={handleTogglePianoRollNote}
                onPreviewNote={(offset) => handlePreviewTrack(selectedTrack, offset)}
                onClearTrack={() =>
                  setProject((p) => ({
                    ...p,
                    tracks: p.tracks.map((t) =>
                      t.id === selectedTrack.id ? clearTrackPattern(t) : t
                    ),
                  }))
                }
              />
            )}

            {project.activeView === 'mixer' && (
              <MixerPanel
                tracks={project.tracks}
                selectedTrackId={selectedTrack.id}
                onSelectTrack={(id) =>
                  setProject((p) => ({ ...p, selectedTrackId: id }))
                }
                onUpdateTrack={handleUpdateTrack}
                onToggleMute={handleToggleMute}
                onToggleSolo={handleToggleSolo}
                onPreviewTrack={(track) => handlePreviewTrack(track)}
              />
            )}

            {project.activeView === 'record' && (
              <RecorderPanel
                selectedTrackName={selectedTrack.name}
                canAddTrack={project.tracks.length < MAX_TRACKS}
                onSaveAsNewTrack={handleSaveAsNewTrack}
                onReplaceSelectedTrack={handleReplaceSelectedTrack}
              />
            )}

            {(() => {
              const targetTrack = selectedStep
                ? project.tracks.find((t) => t.id === selectedStep.trackId) ?? null
                : null;
              const targetNote =
                targetTrack && selectedStep
                  ? getPrimaryStepNote(targetTrack, selectedStep.stepIndex)
                  : null;
              const selectedStepLabel =
                targetTrack && selectedStep
                  ? `${targetTrack.name} · крок ${selectedStep.stepIndex + 1}`
                  : null;

              return (
                <PianoKeyboard
                  trackName={selectedTrack.name}
                  selectedStepLabel={selectedStepLabel}
                  activeStepNote={targetNote}
                  onClearSelectedStep={() => setSelectedStep(null)}
                  onPlayNote={handlePianoPlayNote}
                />
              );
            })()}
          </div>

          {/* Right Column: Channel Settings / Sampler Inspector */}
          <TrackEditor
            track={selectedTrack}
            peaks={selectedPeaks}
            canDelete={project.tracks.length > 1}
            onUpdate={handleUpdateSelectedTrack}
            onPreview={() => handlePreviewTrack(selectedTrack)}
            onOpenRecord={() => setActiveView('record')}
            onDelete={handleDeleteSelectedTrack}
          />
        </div>
      </main>
    </div>
  );
}
