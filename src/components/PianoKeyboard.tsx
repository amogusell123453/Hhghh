import { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { buildWidePianoKeys, formatNoteName } from '../audio/musicTheory';

interface PianoKeyboardProps {
  trackName: string;
  selectedStepLabel?: string | null;
  activeStepNote?: number | null;
  onClearSelectedStep?: () => void;
  onPlayNote: (midiOffset: number) => void;
}

const WIDE_KEYS = buildWidePianoKeys(-12, 16); // До3 to Мі5 (29 keys: 17 white + 12 black)

export function PianoKeyboard({
  trackName,
  selectedStepLabel,
  activeStepNote,
  onClearSelectedStep,
  onPlayNote,
}: PianoKeyboardProps) {
  const [pressedKey, setPressedKey] = useState<number | null>(null);

  useEffect(() => {
    const shortcutMap = new Map<string, number>();
    for (const key of WIDE_KEYS) {
      if (key.shortcut) shortcutMap.set(key.shortcut.toLowerCase(), key.midiOffset);
    }

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.repeat) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      if (e.metaKey || e.ctrlKey || e.altKey) return;

      const offset = shortcutMap.get(e.key.toLowerCase());
      if (offset !== undefined) {
        e.preventDefault();
        setPressedKey(offset);
        onPlayNote(offset);
      }
    };

    const handleKeyUp = () => {
      setPressedKey(null);
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
    };
  }, [onPlayNote]);

  const whiteKeys = WIDE_KEYS.filter((k) => !k.isBlack);
  const blackKeyPositions: Array<{ key: (typeof WIDE_KEYS)[number]; leftPct: number }> = [];
  let whiteCount = 0;
  for (const key of WIDE_KEYS) {
    if (!key.isBlack) {
      whiteCount += 1;
    } else {
      const leftPct = (whiteCount / whiteKeys.length) * 100;
      blackKeyPositions.push({ key, leftPct });
    }
  }

  const assignedNoteLabel =
    activeStepNote !== null && activeStepNote !== undefined
      ? formatNoteName(activeStepNote).ukLabel
      : null;

  return (
    <div
      className={`rounded-xl border transition-colors ${
        selectedStepLabel
          ? 'border-[#FF8C24] bg-[#242830]'
          : 'border-[#353B46] bg-[#242830]'
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-t-lg border-b border-[#343A45] bg-[#2B303A] px-2.5 py-1.5">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="text-xs font-semibold text-[#EDF1F7]">
            {selectedStepLabel ? (
              <span data-testid="piano-target-label" className="text-[#FF9E44]">
                Змінити ноту: {selectedStepLabel}
                {assignedNoteLabel ? ` (зараз ${assignedNoteLabel})` : ''}
              </span>
            ) : (
              <span>Піаніно (До3 – Мі5)</span>
            )}
          </h2>
          {!selectedStepLabel && (
            <span className="text-[11px] text-[#9AA3B2]">
              Звук: {trackName} · клавіші A–K
            </span>
          )}
        </div>

        {selectedStepLabel && onClearSelectedStep && (
          <button
            type="button"
            onClick={onClearSelectedStep}
            className="inline-flex h-6 items-center gap-1 whitespace-nowrap rounded border border-[#495162] bg-[#1E2228] px-2 text-[11px] font-medium text-[#E6EAF0] transition-colors hover:border-[#FF8C24] hover:text-[#FF9E44] focus-visible:outline-2 focus-visible:outline-[#FF8C24]"
          >
            <X className="h-3 w-3" />
            Готово
          </button>
        )}
      </div>

      {/* Compact Wide 29-Key Tactile Piano Surface — No Octave Switching Needed */}
      <div className="studio-scroll overflow-x-auto rounded-b-lg bg-[#14171B] p-2">
        <div className="relative h-24 w-full min-w-[740px] select-none sm:h-28 lg:min-w-0">
          <div className="flex h-full w-full gap-[2px]">
            {whiteKeys.map((k) => {
              const isPressed = pressedKey === k.midiOffset;
              const isAssigned = activeStepNote === k.midiOffset;
              const isMiddleC = k.midiOffset === 0;
              return (
                <button
                  key={k.midiOffset}
                  type="button"
                  onPointerDown={() => {
                    setPressedKey(k.midiOffset);
                    onPlayNote(k.midiOffset);
                  }}
                  onPointerUp={() => setPressedKey(null)}
                  onPointerLeave={() => {
                    if (isPressed) setPressedKey(null);
                  }}
                  aria-label={`Нота ${k.ukLabel} (${k.label})${isAssigned ? ', вибрана для кроку' : ''}`}
                  aria-pressed={isAssigned}
                  className={`relative flex h-full flex-1 flex-col items-center justify-end rounded-b rounded-t-[2px] border pb-1.5 transition-all duration-75 focus-visible:outline-2 focus-visible:outline-[#FF8C24] ${
                    isPressed
                      ? 'translate-y-[2px] border-[#FF8C24] bg-[#FFA857] text-[#14171B]'
                      : isAssigned
                        ? 'border-[#FF8C24] bg-[#FF8C24] text-[#14171B] shadow-[inset_0_1px_0_rgba(255,255,255,0.5)]'
                        : isMiddleC
                          ? 'border-[#FF8C24]/70 bg-[#FFF1E3] text-[#14171B] hover:bg-white'
                          : 'border-[#9BA4B3] bg-[#EAEFF5] text-[#1A1D23] hover:bg-white'
                  }`}
                >
                  <span className="text-[9px] font-bold leading-tight">
                    {k.ukLabel}
                  </span>
                  {k.shortcut && (
                    <span
                      className={`mt-0.5 hidden font-mono text-[9px] sm:inline ${
                        isAssigned || isPressed ? 'text-[#14171B]/75' : 'text-[#5E6778]'
                      }`}
                    >
                      {k.shortcut}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {/* Black keys overlay */}
          {blackKeyPositions.map(({ key, leftPct }) => {
            const isPressed = pressedKey === key.midiOffset;
            const isAssigned = activeStepNote === key.midiOffset;
            return (
              <button
                key={key.midiOffset}
                type="button"
                onPointerDown={(e) => {
                  e.stopPropagation();
                  setPressedKey(key.midiOffset);
                  onPlayNote(key.midiOffset);
                }}
                onPointerUp={() => setPressedKey(null)}
                onPointerLeave={() => {
                  if (isPressed) setPressedKey(null);
                }}
                aria-label={`Нота ${key.ukLabel} (${key.label})${isAssigned ? ', вибрана для кроку' : ''}`}
                aria-pressed={isAssigned}
                style={{
                  left: `${leftPct}%`,
                  width: `${(100 / whiteKeys.length) * 0.62}%`,
                  transform: 'translateX(-50%)',
                }}
                className={`absolute top-0 z-10 flex h-[56%] flex-col items-center justify-end rounded-b-[4px] border pb-2 transition-all duration-75 focus-visible:outline-2 focus-visible:outline-[#FF8C24] ${
                  isPressed || isAssigned
                    ? 'border-[#FFD4A8] bg-[#FF8C24] text-[#14171B] shadow-[0_2px_8px_rgba(255,140,36,0.45)]'
                    : 'border-[#0B0D10] bg-[#1F242C] text-[#BAC3D2] shadow-[0_3px_6px_rgba(0,0,0,0.45)] hover:bg-[#313845]'
                }`}
              >
                <span className="truncate px-0.5 text-[8px] font-semibold leading-none">
                  {key.ukLabel.replace('♯', '#')}
                </span>
                {key.shortcut && (
                  <span
                    className={`mt-0.5 hidden font-mono text-[8px] sm:inline ${
                      isPressed || isAssigned ? 'text-[#14171B]/80' : 'opacity-70'
                    }`}
                  >
                    {key.shortcut}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
