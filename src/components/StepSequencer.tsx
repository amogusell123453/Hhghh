import { Play, Plus } from 'lucide-react';
import { formatNoteName } from '../audio/musicTheory';
import {
  getPrimaryStepNote,
  isTrackAudible,
} from '../audio/studioState';
import {
  PATTERN_LENGTHS,
  type PatternLength,
  type Track,
} from '../audio/types';

export interface SelectedStep {
  trackId: string;
  stepIndex: number;
}

interface StepSequencerProps {
  tracks: Track[];
  patternLength: PatternLength;
  selectedTrackId: string;
  selectedStep: SelectedStep | null;
  currentStep: number;
  isPlaying: boolean;
  canAddTrack: boolean;
  onChangePatternLength: (len: PatternLength) => void;
  onSelectTrack: (trackId: string) => void;
  onStepClick: (trackId: string, stepIndex: number) => void;
  onStepClear: (trackId: string, stepIndex: number) => void;
  onToggleMute: (trackId: string) => void;
  onToggleSolo: (trackId: string) => void;
  onChangeVolume: (trackId: string, volume: number) => void;
  onQuickFill: (trackId: string, interval: number) => void;
  onPreviewTrack: (track: Track) => void;
  onOpenRecord: () => void;
}

function getRowChunks(patternLength: PatternLength): Array<{ start: number; count: number }> {
  if (patternLength === 64) {
    return [
      { start: 0, count: 32 },
      { start: 32, count: 32 },
    ];
  }
  return [{ start: 0, count: patternLength }];
}

function getGridClass(count: number): string {
  if (count === 16) return 'grid-cols-[repeat(16,minmax(0,1fr))]';
  return 'grid-cols-[repeat(32,minmax(0,1fr))]';
}

export function StepSequencer({
  tracks,
  patternLength,
  selectedTrackId,
  selectedStep,
  currentStep,
  isPlaying,
  canAddTrack,
  onChangePatternLength,
  onSelectTrack,
  onStepClick,
  onStepClear,
  onToggleMute,
  onToggleSolo,
  onChangeVolume,
  onQuickFill,
  onPreviewTrack,
  onOpenRecord,
}: StepSequencerProps) {
  const selectedTrack = tracks.find((t) => t.id === selectedTrackId) ?? tracks[0];
  const rowChunks = getRowChunks(patternLength);
  const colsPerRow = rowChunks[0].count;
  const gridClass = getGridClass(colsPerRow);

  return (
    <div className="flex flex-1 flex-col rounded-lg border border-[#383F4C] bg-[#22262E]">
      {/* Compact Channel Rack Header */}
      <div className="flex flex-wrap items-center justify-between gap-1.5 rounded-t-lg border-b border-[#343A45] bg-[#2A2F39] px-2.5 py-1.5">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="text-xs font-semibold text-[#F1F5FA]">
            Channel Rack
          </h2>

          {/* Pattern length switcher (16 / 32 / 64 steps) */}
          <div
            role="group"
            aria-label="Кількість кроків"
            className="flex items-center gap-0.5 rounded border border-[#3E4554] bg-[#16191E] p-0.5"
          >
            {PATTERN_LENGTHS.map((len) => {
              const active = patternLength === len;
              return (
                <button
                  key={len}
                  type="button"
                  onClick={() => onChangePatternLength(len)}
                  aria-pressed={active}
                  aria-label={`${len} кроків`}
                  className={`h-5 rounded px-1.5 font-mono text-[10px] font-semibold tabular-nums transition-colors focus-visible:outline-2 focus-visible:outline-[#FF8C24] ${
                    active
                      ? 'bg-[#FF8C24] text-[#14171B]'
                      : 'text-[#9AA4B5] hover:bg-[#2A2F39] hover:text-white'
                  }`}
                >
                  {len}
                </button>
              );
            })}
          </div>

          <span className="hidden text-[11px] text-[#8E98AA] xl:inline">
            Клік 1 раз — обрати, потім нота на піаніно
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1">
          <span className="hidden text-[10px] text-[#9AA4B5] sm:inline">
            «{selectedTrack.name}»:
          </span>
          <button
            type="button"
            onClick={() => onQuickFill(selectedTrack.id, 4)}
            className="h-6 whitespace-nowrap rounded border border-[#3E4554] bg-[#1A1D23] px-2 font-mono text-[10px] text-[#D7DDE8] transition-colors hover:border-[#FF8C24] hover:text-[#FF9E44] focus-visible:outline-2 focus-visible:outline-[#FF8C24]"
          >
            Кожні 4
          </button>
          <button
            type="button"
            onClick={() => onQuickFill(selectedTrack.id, 2)}
            className="h-6 whitespace-nowrap rounded border border-[#3E4554] bg-[#1A1D23] px-2 font-mono text-[10px] text-[#D7DDE8] transition-colors hover:border-[#FF8C24] hover:text-[#FF9E44] focus-visible:outline-2 focus-visible:outline-[#FF8C24]"
          >
            Кожні 2
          </button>
          <button
            type="button"
            onClick={() => onQuickFill(selectedTrack.id, 0)}
            className="h-6 whitespace-nowrap rounded border border-[#3E4554] bg-[#1A1D23] px-2 text-[10px] text-[#D7DDE8] transition-colors hover:border-[#D46A6A] hover:text-[#F5A3A3] focus-visible:outline-2 focus-visible:outline-[#FF8C24]"
          >
            Стерти ряд
          </button>
        </div>
      </div>

      {/* Compact High-Density FL Studio Step Matrix */}
      <div className="studio-scroll flex-1 overflow-x-auto px-2 py-2">
        <div className={colsPerRow === 32 ? 'min-w-[820px]' : 'min-w-[600px]'}>
          {/* Beat ruler & moving playhead LEDs */}
          <div className="mb-1.5 grid grid-cols-[172px_1fr] items-end gap-2">
            <span className="pl-1 text-[10px] font-medium text-[#8C96A8]">
              Канал · {patternLength} кр.
            </span>
            <div className={`grid ${gridClass} gap-[2px]`}>
              {Array.from({ length: colsPerRow }, (_, i) => {
                const isBarStart = i % 16 === 0;
                const isBeatStart = i % 4 === 0;
                const activeOnTop = isPlaying && currentStep === i;
                const activeOnBottom = isPlaying && rowChunks.length > 1 && currentStep === i + 32;
                const isCurrent = activeOnTop || activeOnBottom;
                return (
                  <div
                    key={i}
                    className={`flex flex-col items-center gap-0.5 ${
                      isBarStart && i > 0 ? 'ml-[3px]' : ''
                    }`}
                  >
                    <span
                      className={`font-mono text-[9px] leading-none tabular-nums ${
                        isCurrent
                          ? 'font-bold text-[#FF9E44]'
                          : isBarStart
                            ? 'font-bold text-[#EDF1F7]'
                            : isBeatStart
                              ? 'font-semibold text-[#A9B2C2]'
                              : 'text-[#555F70]'
                      }`}
                    >
                      {i + 1}
                    </span>
                    <span
                      aria-hidden="true"
                      className={`h-[3px] w-full rounded-full transition-colors ${
                        isCurrent
                          ? 'bg-[#FF8C24]'
                          : isBarStart
                            ? 'bg-[#6A758A]'
                            : isBeatStart
                              ? 'bg-[#454E5F]'
                              : 'bg-[#2C313B]'
                      }`}
                    />
                  </div>
                );
              })}
            </div>
          </div>

          {/* Track Rows */}
          <div className="flex flex-col gap-1.5">
            {tracks.map((track) => {
              const isSelectedTrack = track.id === selectedTrackId;
              const audible = isTrackAudible(track, tracks);
              const accent = track.color || '#FF8C24';

              return (
                <div
                  key={track.id}
                  className={`grid grid-cols-[172px_1fr] items-stretch gap-2 rounded-md border p-1 transition-colors ${
                    isSelectedTrack
                      ? 'border-[#FF8C24]/55 bg-[#2A2F3A]'
                      : 'border-transparent bg-[#1D2026] hover:border-[#39414F]'
                  }`}
                >
                  {/* Compact FL Channel Controls */}
                  <div className="flex min-w-0 items-center gap-1">
                    {/* Mute LED */}
                    <button
                      type="button"
                      onClick={() => onToggleMute(track.id)}
                      aria-label={
                        track.muted
                          ? `Увімкнути звук каналу ${track.name}`
                          : `Вимкнути звук каналу ${track.name}`
                      }
                      aria-pressed={!track.muted}
                      title={track.muted ? 'Увімкнути' : 'Заглушити'}
                      className="flex h-full min-h-[36px] w-4 shrink-0 items-center justify-center rounded border border-[#363D4A] bg-[#16191E] hover:border-[#5D677A] focus-visible:outline-2 focus-visible:outline-[#FF8C24]"
                    >
                      <span
                        aria-hidden="true"
                        className={`h-4 w-1 rounded-full transition-colors ${
                          audible ? 'bg-[#7CE08A]' : 'bg-[#464E5D]'
                        }`}
                      />
                    </button>

                    {/* Solo */}
                    <button
                      type="button"
                      onClick={() => onToggleSolo(track.id)}
                      aria-label={
                        track.solo
                          ? `Вимкнути соло для ${track.name}`
                          : `Слухати тільки ${track.name}`
                      }
                      aria-pressed={Boolean(track.solo)}
                      title="Тільки цей канал (Solo)"
                      className={`flex h-full min-h-[36px] w-5 shrink-0 items-center justify-center rounded border font-mono text-[9px] font-bold transition-colors focus-visible:outline-2 focus-visible:outline-[#FF8C24] ${
                        track.solo
                          ? 'border-[#FF8C24] bg-[#FF8C24] text-[#14171B]'
                          : 'border-[#363D4A] bg-[#16191E] text-[#8E97A8] hover:border-[#626C80] hover:text-white'
                      }`}
                    >
                      S
                    </button>

                    {/* Inline Volume (compact) */}
                    <div className="flex w-8 shrink-0 items-center">
                      <input
                        type="range"
                        aria-label={`Гучність каналу ${track.name}`}
                        min={0}
                        max={1}
                        step={0.01}
                        value={track.volume}
                        onChange={(e) =>
                          onChangeVolume(track.id, Number(e.target.value))
                        }
                        className="studio-slider"
                      />
                    </div>

                    {/* Channel Selector Button */}
                    <button
                      type="button"
                      onClick={() => onSelectTrack(track.id)}
                      className={`relative flex h-full min-h-[36px] min-w-0 flex-1 items-center overflow-hidden rounded border px-1.5 text-left transition-colors focus-visible:outline-2 focus-visible:outline-[#FF8C24] ${
                        isSelectedTrack
                          ? 'border-[#FF8C24] bg-[#363C49] text-white'
                          : 'border-[#3E4554] bg-[#2D333E] text-[#E6EAF0] hover:border-[#616C80]'
                      }`}
                    >
                      <span
                        aria-hidden="true"
                        className="absolute inset-y-0 left-0 w-[3px]"
                        style={{ backgroundColor: accent }}
                      />
                      <span className="truncate pl-1 text-[11px] font-semibold">
                        {track.name}
                      </span>
                    </button>

                    {/* Preview */}
                    <button
                      type="button"
                      onClick={() => {
                        onSelectTrack(track.id);
                        onPreviewTrack(track);
                      }}
                      aria-label={`Прослухати канал ${track.name}`}
                      className="flex h-full min-h-[36px] w-6 shrink-0 items-center justify-center rounded border border-[#3B4250] bg-[#1A1D23] text-[#D7DDE8] transition-colors hover:border-[#FF8C24] hover:text-[#FF9E44] focus-visible:outline-2 focus-visible:outline-[#FF8C24]"
                    >
                      <Play className="h-3 w-3 fill-current" />
                    </button>
                  </div>

                  {/* Compact FL Step Pads — 1 row (16/32) or 2 stacked rows of 32 (64 steps total) */}
                  <div className="flex flex-col justify-center gap-[3px]">
                    {rowChunks.map((chunk) => (
                      <div
                        key={chunk.start}
                        className={`grid ${gridClass} gap-[2px]`}
                      >
                        {Array.from({ length: chunk.count }, (_, localIdx) => {
                          const stepIdx = chunk.start + localIdx;
                          const active = Boolean(track.steps[stepIdx]);
                          const isBarStart = localIdx % 16 === 0 && localIdx > 0;
                          const isBeatGroupAlt = Math.floor(stepIdx / 4) % 2 === 1;
                          const isCurrent = isPlaying && currentStep === stepIdx;
                          const primaryNote = getPrimaryStepNote(track, stepIdx);
                          const isOn = active || primaryNote !== null;
                          const isStepSelected =
                            selectedStep?.trackId === track.id &&
                            selectedStep?.stepIndex === stepIdx;
                          const noteOffset = primaryNote ?? 0;
                          const noteInfo = formatNoteName(noteOffset + track.pitchSemitones);
                          const shortUk = noteInfo.ukLabel.replace(/\d+|-/g, '');
                          const barPct = Math.max(
                            18,
                            Math.min(100, Math.round(((noteOffset + 12) / 28) * 100))
                          );
                          const padHeight =
                            patternLength === 64
                              ? 'h-[26px]'
                              : patternLength === 32
                                ? 'h-[36px]'
                                : 'h-[42px]';

                          return (
                            <button
                              key={stepIdx}
                              type="button"
                              onClick={() => onStepClick(track.id, stepIdx)}
                              onContextMenu={(e) => {
                                e.preventDefault();
                                onStepClear(track.id, stepIdx);
                              }}
                              title={
                                isOn
                                  ? `${track.name} · крок ${stepIdx + 1} · ${noteInfo.ukLabel}`
                                  : `${track.name} · крок ${stepIdx + 1}`
                              }
                              data-step-selected={isStepSelected ? 'true' : 'false'}
                              aria-label={
                                isOn
                                  ? `${track.name}, крок ${stepIdx + 1}, нота ${noteInfo.ukLabel}${isStepSelected ? ', обрано' : ''}`
                                  : `${track.name}, крок ${stepIdx + 1}, вимкнено`
                              }
                              aria-pressed={isOn}
                              className={`relative flex ${padHeight} w-full flex-col items-center justify-center overflow-hidden rounded-[3px] border transition-all duration-75 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#FF8C24] active:scale-95 ${
                                isBarStart ? 'ml-[3px]' : ''
                              } ${
                                isOn
                                  ? audible
                                    ? isStepSelected
                                      ? 'border-[#FFD4A8] bg-[#FF8C24] text-[#14171B] shadow-[0_0_0_1px_rgba(255,140,36,0.6)]'
                                      : isSelectedTrack
                                        ? 'border-[#F0B475] bg-[#E88A35] text-[#14171B]'
                                        : 'border-[#DCE3EE] bg-[#CFD6E2] text-[#14171B]'
                                    : 'border-[#505868] bg-[#454D5C] text-[#AAB3C2]'
                                  : isBeatGroupAlt
                                    ? 'border-[#303642] bg-[#282D36] hover:border-[#5D677A]'
                                    : 'border-[#3D4554] bg-[#353C49] hover:border-[#6A758A]'
                              } ${
                                isCurrent
                                  ? 'ring-2 ring-[#7CE08A] ring-offset-0'
                                  : isStepSelected && !isOn
                                    ? 'ring-2 ring-[#FF8C24]'
                                    : ''
                              }`}
                            >
                              {isOn ? (
                                <>
                                  <span
                                    aria-hidden="true"
                                    className={`max-w-full truncate px-[1px] font-sans font-bold leading-none ${
                                      patternLength === 64
                                        ? 'text-[7.5px]'
                                        : 'text-[9px]'
                                    }`}
                                  >
                                    {patternLength === 64 ? shortUk : noteInfo.ukLabel}
                                  </span>
                                  <span
                                    aria-hidden="true"
                                    className="pointer-events-none absolute inset-x-0 bottom-0 h-[3px] bg-black/20"
                                  >
                                    <span
                                      className={`block h-full ${
                                        isStepSelected
                                          ? 'bg-[#14171B]'
                                          : isSelectedTrack
                                            ? 'bg-[#14171B]/75'
                                            : 'bg-[#FF8C24]'
                                      }`}
                                      style={{ width: `${barPct}%` }}
                                    />
                                  </span>
                                </>
                              ) : (
                                <span
                                  aria-hidden="true"
                                  className={`rounded-full bg-black/25 ${
                                    patternLength === 64 ? 'h-1 w-2' : 'h-1 w-2.5'
                                  }`}
                                />
                              )}
                            </button>
                          );
                        })}
                      </div>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Compact Bottom Rack Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-b-lg border-t border-[#343A45] bg-[#1C2026] px-2.5 py-1.5">
        <button
          type="button"
          onClick={onOpenRecord}
          disabled={!canAddTrack}
          className="inline-flex h-7 items-center gap-1 whitespace-nowrap rounded border border-dashed border-[#495162] px-2.5 text-[11px] font-medium text-[#D7DDE8] transition-colors hover:border-[#FF8C24] hover:text-[#FF9E44] disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-[#FF8C24]"
        >
          <Plus className="h-3 w-3" />
          Додати свій звук
        </button>

        <span className="text-[10px] text-[#8E98AA]">
          1 клік — вибрати · 2-й клік — прибрати · правий клік — стерти
        </span>
      </div>
    </div>
  );
}
