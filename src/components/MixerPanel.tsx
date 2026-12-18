import { Play } from 'lucide-react';
import { formatPitchBadge } from '../audio/musicTheory';
import { isTrackAudible } from '../audio/studioState';
import type { Track } from '../audio/types';

interface MixerPanelProps {
  tracks: Track[];
  selectedTrackId: string;
  onSelectTrack: (trackId: string) => void;
  onUpdateTrack: (trackId: string, patch: Partial<Track>) => void;
  onToggleMute: (trackId: string) => void;
  onToggleSolo: (trackId: string) => void;
  onPreviewTrack: (track: Track) => void;
}

export function MixerPanel({
  tracks,
  selectedTrackId,
  onSelectTrack,
  onUpdateTrack,
  onToggleMute,
  onToggleSolo,
  onPreviewTrack,
}: MixerPanelProps) {
  return (
    <div className="flex flex-1 flex-col rounded-xl border border-[#353B46] bg-[#242830]">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#343A45] bg-[#2B303A] px-4 py-2.5 rounded-t-xl">
        <div>
          <h2 className="text-sm font-semibold text-[#EDF1F7]">Mixer (Мікшер)</h2>
          <p className="text-xs text-[#9AA3B2]">
            Зручні вертикальні фейдери гучності, ехо, яскравість і швидке Mute/Solo для кожного каналу.
          </p>
        </div>
      </div>

      <div className="studio-scroll flex-1 overflow-x-auto p-4">
        <div className="flex min-w-max items-stretch gap-3">
          {tracks.map((track, idx) => {
            const isSelected = track.id === selectedTrackId;
            const audible = isTrackAudible(track, tracks);
            const accent = track.color || '#FF8C24';
            const volPct = Math.round(track.volume * 100);

            return (
              <div
                key={track.id}
                onClick={() => onSelectTrack(track.id)}
                className={`flex w-[112px] shrink-0 flex-col rounded-lg border transition-colors ${
                  isSelected
                    ? 'border-[#FF8C24] bg-[#2B313C]'
                    : 'border-[#363D4A] bg-[#1F232A] hover:border-[#505869]'
                }`}
              >
                {/* Channel Number & Color Stripe */}
                <div className="relative flex flex-col gap-0.5 overflow-hidden rounded-t-lg border-b border-[#343A45] bg-[#272C35] px-2.5 py-2">
                  <span
                    aria-hidden="true"
                    className="absolute inset-x-0 top-0 h-[3px]"
                    style={{ backgroundColor: accent }}
                  />
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-[10px] text-[#8D96A6] tabular-nums">
                      CH {idx + 1}
                    </span>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onPreviewTrack(track);
                      }}
                      aria-label={`Прослухати ${track.name}`}
                      className="flex h-5 w-5 items-center justify-center rounded bg-[#181B20] text-[#CFD6E2] hover:text-[#FF8C24] focus-visible:outline-2 focus-visible:outline-[#FF8C24]"
                    >
                      <Play className="h-2.5 w-2.5 fill-current" />
                    </button>
                  </div>
                  <span className="truncate text-xs font-semibold text-[#EDF1F7]">
                    {track.name}
                  </span>
                </div>

                {/* Vertical Fader Section */}
                <div className="flex flex-col items-center gap-2 py-3">
                  <span className="font-mono text-[11px] font-semibold tabular-nums text-[#E6EAF0]">
                    {volPct}%
                  </span>
                  <div className="flex items-center justify-center rounded-md border border-[#323843] bg-[#16191E] px-2 py-2">
                    <input
                      type="range"
                      aria-label={`Фейдер гучності ${track.name}`}
                      min={0}
                      max={1}
                      step={0.01}
                      value={track.volume}
                      onChange={(e) =>
                        onUpdateTrack(track.id, { volume: Number(e.target.value) })
                      }
                      className="mixer-fader"
                    />
                  </div>
                </div>

                {/* Quick FX sliders */}
                <div className="flex flex-col gap-2 border-t border-[#323843] px-2.5 py-2.5">
                  <label className="flex flex-col gap-1 text-[10px] text-[#9AA3B2]">
                    <span className="flex justify-between">
                      <span>Ехо</span>
                      <span className="font-mono tabular-nums">
                        {Math.round(track.echo * 100)}%
                      </span>
                    </span>
                    <input
                      type="range"
                      min={0}
                      max={0.85}
                      step={0.01}
                      value={track.echo}
                      onChange={(e) =>
                        onUpdateTrack(track.id, { echo: Number(e.target.value) })
                      }
                      className="studio-slider"
                    />
                  </label>

                  <label className="flex flex-col gap-1 text-[10px] text-[#9AA3B2]">
                    <span className="flex justify-between">
                      <span>Тембр</span>
                      <span className="font-mono tabular-nums">
                        {Math.round(track.tone * 100)}%
                      </span>
                    </span>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.01}
                      value={track.tone}
                      onChange={(e) =>
                        onUpdateTrack(track.id, { tone: Number(e.target.value) })
                      }
                      className="studio-slider"
                    />
                  </label>

                  <div className="flex items-center justify-between pt-0.5 text-[10px] text-[#9AA3B2]">
                    <span>Тон</span>
                    <span className="font-mono font-semibold tabular-nums text-[#FF9E44]">
                      {formatPitchBadge(track.pitchSemitones)}
                    </span>
                  </div>
                </div>

                {/* Mute / Solo hardware switches */}
                <div className="mt-auto grid grid-cols-2 gap-1 border-t border-[#323843] p-2">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onToggleMute(track.id);
                    }}
                    aria-label={
                      track.muted
                        ? `Увімкнути ${track.name}`
                        : `Заглушити ${track.name}`
                    }
                    aria-pressed={!track.muted}
                    className={`h-7 rounded border font-mono text-[10px] font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-[#FF8C24] ${
                      audible
                        ? 'border-[#5CA86A] bg-[#243B2B] text-[#8CE69B]'
                        : 'border-[#39404D] bg-[#181B20] text-[#788294]'
                    }`}
                  >
                    ON
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onToggleSolo(track.id);
                    }}
                    aria-label={
                      track.solo
                        ? `Вимкнути соло ${track.name}`
                        : `Соло ${track.name}`
                    }
                    aria-pressed={Boolean(track.solo)}
                    className={`h-7 rounded border font-mono text-[10px] font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-[#FF8C24] ${
                      track.solo
                        ? 'border-[#FF8C24] bg-[#FF8C24] text-[#14171B]'
                        : 'border-[#39404D] bg-[#181B20] text-[#8D96A6] hover:text-white'
                    }`}
                  >
                    S
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
