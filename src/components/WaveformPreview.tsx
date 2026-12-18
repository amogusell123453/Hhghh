interface WaveformPreviewProps {
  peaks: number[];
  trimStart: number;
  trimEnd: number;
  reverse: boolean;
  label: string;
  accentColor?: string;
  onPreview: () => void;
}

export function WaveformPreview({
  peaks,
  trimStart,
  trimEnd,
  reverse,
  label,
  accentColor = '#FF8C24',
  onPreview,
}: WaveformPreviewProps) {
  const ordered = reverse ? [...peaks].reverse() : peaks;
  const bars = ordered.length > 0 ? ordered : Array.from({ length: 64 }, () => 0.12);

  return (
    <button
      type="button"
      onClick={onPreview}
      aria-label={`Прослухати звук ${label}`}
      className="group relative flex h-14 w-full items-center justify-between gap-[2px] overflow-hidden rounded-md border border-[#323843] bg-[#14171B] px-2.5 py-1.5 text-left transition-colors hover:border-[#FF8C24]/70 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#FF8C24]"
    >
      {/* Subtle horizontal center line */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-1/2 h-px bg-white/10"
      />

      {/* Dimmed excluded regions outside trim bounds */}
      {trimStart > 0 && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 left-0 bg-black/55"
          style={{ width: `${trimStart * 100}%` }}
        />
      )}
      {trimEnd < 1 && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 right-0 bg-black/55"
          style={{ width: `${(1 - trimEnd) * 100}%` }}
        />
      )}

      {/* Trim markers */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-y-0 w-[2px] bg-[#FF8C24]"
        style={{ left: `${trimStart * 100}%` }}
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-y-0 w-[2px] bg-[#FF8C24]"
        style={{ left: `${trimEnd * 100}%` }}
      />

      {bars.map((peak, i) => {
        const ratio = i / Math.max(1, bars.length - 1);
        const inRange = ratio >= trimStart && ratio <= trimEnd;
        const heightPct = Math.max(8, Math.round(peak * 96));
        return (
          <span
            key={i}
            aria-hidden="true"
            className="w-full max-w-[4px] rounded-full transition-colors"
            style={{
              height: `${heightPct}%`,
              backgroundColor: inRange ? accentColor : '#383E4A',
              opacity: inRange ? 0.92 : 0.65,
            }}
          />
        );
      })}
    </button>
  );
}
