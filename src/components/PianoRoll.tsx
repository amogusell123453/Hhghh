import { Trash2 } from 'lucide-react';
import { buildPianoRollRows, formatPitchBadge } from '../audio/musicTheory';
import { countActiveNotesInTrack } from '../audio/studioState';
import {
  PATTERN_LENGTHS,
  type PatternLength,
  type Track,
} from '../audio/types';

interface PianoRollProps {
  track: Track;
  patternLength: PatternLength;
  currentStep: number;
  isPlaying: boolean;
  onChangePatternLength: (len: PatternLength) => void;
  onToggleNote: (stepIndex: number, midiOffset: number) => void;
  onPreviewNote: (midiOffset: number) => void;
  onClearTrack: () => void;
}

const PIANO_ROLL_ROWS = buildPianoRollRows(-12, 12);

function getGridClass(len: PatternLength): string {
  if (len === 16) return 'grid-cols-[repeat(16,minmax(0,1fr))]';
  if (len === 32) return 'grid-cols-[repeat(32,minmax(0,1fr))]';
  return 'grid-cols-[repeat(64,minmax(0,1fr))]';
}

export function PianoRoll({
  track,
  patternLength,
  currentStep,
  isPlaying,
  onChangePatternLength,
  onToggleNote,
  onPreviewNote,
  onClearTrack,
}: PianoRollProps) {
  const noteCount = countActiveNotesInTrack(track, patternLength);
  const gridClass = getGridClass(patternLength);

  return (
    <div className="flex flex-1 flex-col rounded-lg border border-[#353B46] bg-[#242830]">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-t-lg border-b border-[#343A45] bg-[#2B303A] px-2.5 py-1.5">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="text-xs font-semibold text-[#EDF1F7]">
            Piano Roll: {track.name}
          </h2>

          <div
            role="group"
            aria-label="Кількість кроків у Piano Roll"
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

          <span className="text-[10px] text-[#9AA3B2]">
            Тон: {formatPitchBadge(track.pitchSemitones)} · Нот: {noteCount}
          </span>
        </div>

        <button
          type="button"
          onClick={onClearTrack}
          className="inline-flex h-6 items-center gap-1 whitespace-nowrap rounded border border-[#3D4452] bg-[#1E2228] px-2 text-[10px] font-medium text-[#CFD6E2] transition-colors hover:border-[#D46A6A] hover:text-[#F09A9A] focus-visible:outline-2 focus-visible:outline-[#FF8C24]"
        >
          <Trash2 className="h-3 w-3" />
          Очистити канал
        </button>
      </div>

      <div className="studio-scroll max-h-[540px] overflow-auto rounded-b-lg bg-[#1D2127] p-2">
        <div className={patternLength === 64 ? 'min-w-[960px]' : patternLength === 32 ? 'min-w-[700px]' : 'min-w-[540px]'}>
          <div className="mb-1 grid grid-cols-[76px_1fr] items-center gap-1.5">
            <span className="px-1 text-[10px] font-medium text-[#8C96A8]">Нота</span>
            <div className={`grid ${gridClass} gap-[1px]`}>
              {Array.from({ length: patternLength }, (_, step) => {
                const isBarStart = step % 16 === 0;
                const isBeatStart = step % 4 === 0;
                const isCurrent = isPlaying && currentStep === step;
                return (
                  <div
                    key={step}
                    className={`rounded-t py-0.5 text-center font-mono text-[8.5px] leading-none tabular-nums ${
                      isCurrent
                        ? 'bg-[#FF8C24]/30 font-bold text-[#FF9E44]'
                        : isBarStart
                          ? 'bg-[#2C333F] font-bold text-[#EDF1F7]'
                          : isBeatStart
                            ? 'font-semibold text-[#9BA4B5]'
                            : 'text-[#4B5361]'
                    }`}
                  >
                    {isBarStart
                      ? `Т${Math.floor(step / 16) + 1}`
                      : isBeatStart && patternLength <= 32
                        ? `${Math.floor(step / 4) + 1}`
                        : isBeatStart
                          ? '·'
                          : ''}
                  </div>
                );
              })}
            </div>
          </div>

          <div className="flex flex-col gap-[1px]">
            {PIANO_ROLL_ROWS.map((row) => (
              <div
                key={row.midiOffset}
                className="grid grid-cols-[76px_1fr] items-center gap-1.5"
              >
                <button
                  type="button"
                  onClick={() => onPreviewNote(row.midiOffset)}
                  aria-label={`Прослухати ноту ${row.ukLabel}`}
                  className={`flex h-[18px] items-center justify-between gap-1 rounded-[3px] border px-1.5 font-mono text-[9.5px] font-medium tabular-nums transition-colors focus-visible:outline-2 focus-visible:outline-[#FF8C24] ${
                    row.isBlack
                      ? 'border-[#121519] bg-[#16191E] text-[#9AA3B2] hover:bg-[#242932] hover:text-white'
                      : row.midiOffset === 0
                        ? 'border-[#FF8C24] bg-[#FFE8D1] text-[#1C1F26] hover:bg-[#FFD9B5]'
                        : 'border-[#B8C0CC] bg-[#E8ECF2] text-[#1A1D23] hover:bg-white'
                  }`}
                >
                  <span className="whitespace-nowrap font-sans text-[9.5px] font-bold leading-none">
                    {row.ukLabel}
                  </span>
                  <span className="whitespace-nowrap text-[8.5px] leading-none opacity-65">
                    {row.label}
                  </span>
                </button>

                <div className={`grid ${gridClass} gap-[1px]`}>
                  {Array.from({ length: patternLength }, (_, stepIdx) => {
                    const stepNotes = track.notes[stepIdx];
                    const hasExplicit = stepNotes?.includes(row.midiOffset) ?? false;
                    const hasImplicitBase =
                      row.midiOffset === 0 &&
                      (!stepNotes || stepNotes.length === 0) &&
                      track.steps[stepIdx];
                    const isActive = hasExplicit || hasImplicitBase;
                    const isBarLine = stepIdx % 16 === 0 && stepIdx > 0;
                    const isBeatAlt = Math.floor(stepIdx / 4) % 2 === 1;
                    const isCurrent = isPlaying && currentStep === stepIdx;

                    return (
                      <button
                        key={stepIdx}
                        type="button"
                        onClick={() => {
                          onToggleNote(stepIdx, row.midiOffset);
                          if (!isActive) onPreviewNote(row.midiOffset);
                        }}
                        title={`${row.ukLabel} · крок ${stepIdx + 1}`}
                        aria-label={`${row.ukLabel}, крок ${stepIdx + 1}, ${isActive ? 'нота стоїть' : 'порожньо'}`}
                        aria-pressed={isActive}
                        className={`flex h-[18px] w-full items-center justify-center rounded-[2px] border text-[7.5px] font-bold transition-colors focus-visible:outline-2 focus-visible:outline-[#FF8C24] ${
                          isBarLine ? 'border-l-[#5D687D]' : ''
                        } ${
                          isActive
                            ? 'border-[#FFD1A1] bg-[#FF9E44] text-[#14171B] shadow-[inset_0_1px_0_rgba(255,255,255,0.45)]'
                            : row.isBlack
                              ? isBeatAlt
                                ? 'border-[#232830] bg-[#1F232B] hover:bg-[#2E3440]'
                                : 'border-[#272C36] bg-[#242830] hover:bg-[#323845]'
                              : isBeatAlt
                                ? 'border-[#2D333E] bg-[#292E37] hover:bg-[#38404F]'
                                : 'border-[#323945] bg-[#2E343F] hover:bg-[#3D4555]'
                        } ${isCurrent ? 'ring-1 ring-[#7CE08A]' : ''}`}
                      >
                        {isActive && patternLength <= 32 ? (
                          <span className="truncate px-0.5 leading-none">
                            {row.ukLabel.replace(/\d+|-/g, '')}
                          </span>
                        ) : null}
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
