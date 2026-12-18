import {
  ArrowLeftRight,
  Mic,
  Play,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import {
  formatDuration,
  formatNoteName,
  formatPitchBadge,
} from '../audio/musicTheory';
import type { Track } from '../audio/types';
import { WaveformPreview } from './WaveformPreview';

interface TrackEditorProps {
  track: Track;
  peaks: number[];
  canDelete: boolean;
  onUpdate: (patch: Partial<Track>, previewPitch?: boolean) => void;
  onPreview: () => void;
  onOpenRecord: () => void;
  onDelete: () => void;
}

export function TrackEditor({
  track,
  peaks,
  canDelete,
  onUpdate,
  onPreview,
  onOpenRecord,
  onDelete,
}: TrackEditorProps) {
  const shiftedNote = formatNoteName(track.pitchSemitones);
  const accent = track.color || '#FF8C24';

  return (
    <aside className="flex flex-col rounded-lg border border-[#353B46] bg-[#242830]">
      <div className="relative flex items-center justify-between gap-2 overflow-hidden rounded-t-lg border-b border-[#343A45] bg-[#2B303A] px-3 py-2">
        <span
          aria-hidden="true"
          className="absolute inset-x-0 top-0 h-[3px]"
          style={{ backgroundColor: accent }}
        />
        <div className="min-w-0 flex-1">
          <label htmlFor="track-name-input" className="sr-only">
            Назва каналу
          </label>
          <input
            id="track-name-input"
            type="text"
            value={track.name}
            maxLength={28}
            onChange={(e) => onUpdate({ name: e.target.value })}
            className="w-full truncate rounded border border-transparent bg-transparent px-1 py-0.5 text-sm font-semibold text-[#EDF1F7] transition-colors hover:border-[#424957] focus:border-[#FF8C24] focus:bg-[#1A1D23] focus:outline-none"
          />
          <p className="px-1 text-[10px] text-[#9AA3B2]">
            {track.source === 'custom' ? 'Ваш запис' : 'Семплер · Вбудований'}
            {track.durationSec ? ` · ${formatDuration(track.durationSec)}` : ''}
          </p>
        </div>

        <button
          type="button"
          onClick={onPreview}
          aria-label={`Прослухати ${track.name}`}
          className="inline-flex h-7 shrink-0 items-center gap-1 whitespace-nowrap rounded border border-[#FF8C24]/80 bg-[#FF8C24] px-2.5 text-[11px] font-semibold text-[#14171B] transition-colors hover:bg-[#FFA04A] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#FF8C24]"
        >
          <Play className="h-3 w-3 fill-current" />
          Слухати
        </button>
      </div>

      <div className="flex flex-col gap-2.5 p-2.5">
        <div className="flex flex-col gap-1.5">
          <WaveformPreview
            peaks={peaks}
            trimStart={track.trimStart}
            trimEnd={track.trimEnd}
            reverse={track.reverse}
            label={track.name}
            accentColor={accent}
            onPreview={onPreview}
          />
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-0.5 text-[11px] text-[#9AA3B2]">
              <span className="flex justify-between">
                <span>Початок</span>
                <span className="font-mono tabular-nums text-[#E6EAF0]">
                  {Math.round(track.trimStart * 100)}%
                </span>
              </span>
              <input
                type="range"
                min={0}
                max={0.9}
                step={0.01}
                value={track.trimStart}
                onChange={(e) => {
                  const val = Number(e.target.value);
                  onUpdate({
                    trimStart: val,
                    trimEnd: Math.max(val + 0.08, track.trimEnd),
                  });
                }}
                className="studio-slider"
              />
            </label>

            <label className="flex flex-col gap-0.5 text-[11px] text-[#9AA3B2]">
              <span className="flex justify-between">
                <span>Кінець</span>
                <span className="font-mono tabular-nums text-[#E6EAF0]">
                  {Math.round(track.trimEnd * 100)}%
                </span>
              </span>
              <input
                type="range"
                min={0.1}
                max={1}
                step={0.01}
                value={track.trimEnd}
                onChange={(e) => {
                  const val = Number(e.target.value);
                  onUpdate({
                    trimEnd: val,
                    trimStart: Math.min(val - 0.08, track.trimStart),
                  });
                }}
                className="studio-slider"
              />
            </label>
          </div>
        </div>

        <div className="flex flex-col gap-1.5 border-t border-[#343A45] pt-2.5">
          <div className="flex items-baseline justify-between">
            <span className="text-xs font-semibold text-[#EDF1F7]">
              Висота ноти (Тон)
            </span>
            <span
              data-testid="pitch-readout"
              className="font-mono text-xs font-semibold tabular-nums text-[#FF9E44]"
            >
              {formatPitchBadge(track.pitchSemitones)} · {shiftedNote.ukLabel}
            </span>
          </div>

          <input
            type="range"
            aria-label="Висота ноти у півтонах"
            min={-12}
            max={12}
            step={1}
            value={track.pitchSemitones}
            onChange={(e) => onUpdate({ pitchSemitones: Number(e.target.value) })}
            className="studio-slider studio-slider-accent"
          />

          <div className="grid grid-cols-3 gap-1.5">
            {[-1, 0, 1].map((step) => {
              const isReset = step === 0;
              const nextVal = isReset
                ? 0
                : Math.max(-12, Math.min(12, track.pitchSemitones + step));
              const label =
                step === 0
                  ? '0'
                  : step > 0
                    ? '+1'
                    : '-1';
              const fullLabel =
                step === 0
                  ? 'Скинути (0)'
                  : step > 0
                    ? '+1 півтон'
                    : '-1 півтон';
              return (
                <button
                  key={step}
                  type="button"
                  onClick={() => onUpdate({ pitchSemitones: nextVal }, true)}
                  aria-label={
                    isReset
                      ? 'Скинути тон до нуля'
                      : step > 0
                        ? 'Підняти тон на 1 півтон'
                        : 'Опустити тон на 1 півтон'
                  }
                  className={`h-7 whitespace-nowrap rounded border px-1 font-mono text-[11px] font-medium tabular-nums transition-colors focus-visible:outline-2 focus-visible:outline-[#FF8C24] ${
                    isReset && track.pitchSemitones === 0
                      ? 'border-[#FF8C24] bg-[#FF8C24] text-[#14171B] font-semibold'
                      : 'border-[#3C4352] bg-[#1A1D23] text-[#DCE2EC] hover:border-[#FF8C24] hover:text-[#FF9E44]'
                  }`}
                >
                  <span className="hidden 2xl:inline">{fullLabel}</span>
                  <span className="2xl:hidden">{label}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="grid grid-cols-1 gap-2 border-t border-[#343A45] pt-2.5">
          <label className="flex flex-col gap-0.5 text-[11px] text-[#9AA3B2]">
            <span className="flex justify-between font-medium">
              <span className="text-[#E6EAF0]">Швидкість</span>
              <span className="font-mono tabular-nums text-[#E6EAF0]">
                {track.speed.toFixed(2)}×
              </span>
            </span>
            <input
              type="range"
              min={0.5}
              max={2}
              step={0.05}
              value={track.speed}
              onChange={(e) => onUpdate({ speed: Number(e.target.value) })}
              className="studio-slider"
            />
          </label>

          <label className="flex flex-col gap-0.5 text-[11px] text-[#9AA3B2]">
            <span className="flex justify-between font-medium">
              <span className="text-[#E6EAF0]">Гучність</span>
              <span className="font-mono tabular-nums text-[#E6EAF0]">
                {Math.round(track.volume * 100)}%
              </span>
            </span>
            <input
              type="range"
              min={0}
              max={1}
              step={0.01}
              value={track.volume}
              onChange={(e) => onUpdate({ volume: Number(e.target.value) })}
              className="studio-slider"
            />
          </label>

          <label className="flex flex-col gap-0.5 text-[11px] text-[#9AA3B2]">
            <span className="flex justify-between font-medium">
              <span className="text-[#E6EAF0]">Ехо</span>
              <span className="font-mono tabular-nums text-[#E6EAF0]">
                {Math.round(track.echo * 100)}%
              </span>
            </span>
            <input
              type="range"
              min={0}
              max={0.85}
              step={0.01}
              value={track.echo}
              onChange={(e) => onUpdate({ echo: Number(e.target.value) })}
              className="studio-slider"
            />
          </label>

          <label className="flex flex-col gap-0.5 text-[11px] text-[#9AA3B2]">
            <span className="flex justify-between font-medium">
              <span className="text-[#E6EAF0]">Тембр (яскравість)</span>
              <span className="font-mono tabular-nums text-[#E6EAF0]">
                {Math.round(track.tone * 100)}%
              </span>
            </span>
            <input
              type="range"
              min={0}
              max={1}
              step={0.01}
              value={track.tone}
              onChange={(e) => onUpdate({ tone: Number(e.target.value) })}
              className="studio-slider"
            />
          </label>
        </div>

        <div className="flex flex-wrap gap-1.5 border-t border-[#343A45] pt-2.5">
          <button
            type="button"
            onClick={() => onUpdate({ reverse: !track.reverse })}
            aria-pressed={track.reverse}
            className={`inline-flex h-8 flex-1 items-center justify-center gap-1 whitespace-nowrap rounded border px-2 text-[11px] font-medium transition-colors focus-visible:outline-2 focus-visible:outline-[#FF8C24] ${
              track.reverse
                ? 'border-[#FF8C24] bg-[#FF8C24] text-[#14171B] font-semibold'
                : 'border-[#3C4352] bg-[#1A1D23] text-[#E6EAF0] hover:border-[#606A7E]'
            }`}
          >
            <ArrowLeftRight className="h-3 w-3" />
            Реверс
          </button>

          <button
            type="button"
            onClick={() =>
              onUpdate({
                pitchSemitones: 0,
                speed: 1,
                echo: 0,
                tone: 1,
                reverse: false,
                trimStart: 0,
                trimEnd: 1,
              })
            }
            aria-label="Скинути ефекти каналу"
            className="inline-flex h-8 items-center justify-center gap-1 whitespace-nowrap rounded border border-[#3C4352] bg-[#1A1D23] px-2 text-[11px] font-medium text-[#CFD6E2] transition-colors hover:border-[#606A7E] hover:text-white focus-visible:outline-2 focus-visible:outline-[#FF8C24]"
          >
            <RotateCcw className="h-3 w-3" />
            Скинути
          </button>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={onOpenRecord}
            className="inline-flex h-8 flex-1 items-center justify-center gap-1 whitespace-nowrap rounded border border-[#3C4352] bg-[#1F232A] px-2 text-[11px] font-medium text-[#E6EAF0] transition-colors hover:border-[#FF8C24] hover:text-[#FF9E44] focus-visible:outline-2 focus-visible:outline-[#FF8C24]"
          >
            <Mic className="h-3 w-3" />
            Записати новий
          </button>

          {canDelete && (
            <button
              type="button"
              onClick={onDelete}
              aria-label={`Видалити канал ${track.name}`}
              className="inline-flex h-8 items-center justify-center rounded border border-[#4D3032] bg-[#2B1D1F] px-2.5 text-[11px] font-medium text-[#F59B9B] transition-colors hover:border-[#D46A6A] hover:bg-[#3A2427] focus-visible:outline-2 focus-visible:outline-[#FF8C24]"
            >
              <Trash2 className="h-3 w-3" />
            </button>
          )}
        </div>
      </div>
    </aside>
  );
}
