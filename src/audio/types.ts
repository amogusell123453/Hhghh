export const STEP_COUNT = 64;
export const PATTERN_LENGTHS = [16, 32, 64] as const;
export type PatternLength = (typeof PATTERN_LENGTHS)[number];
export const DEFAULT_PATTERN_LENGTH: PatternLength = 64;
export const MAX_TRACKS = 8;
export const MIN_BPM = 60;
export const MAX_BPM = 180;
export const MIN_PITCH = -12;
export const MAX_PITCH = 12;

export type BuiltInSource = 'kick' | 'snare' | 'hihat' | 'synth';
export type TrackSource = BuiltInSource | 'custom';
export type StudioView = 'sequencer' | 'pianoRoll' | 'mixer' | 'record';

export const TRACK_COLORS = [
  '#E8873C', // amber
  '#5A9BD4', // steel blue
  '#6BB88F', // sage green
  '#D46A6A', // dusty coral
  '#A584C8', // muted violet
  '#C9A64C', // warm ochre
  '#53A6A6', // muted teal
  '#9AA3B2', // slate
] as const;

export interface Track {
  id: string;
  name: string;
  source: TrackSource;
  muted: boolean;
  solo?: boolean;
  color?: string;
  pitchSemitones: number;
  speed: number;
  volume: number;
  echo: number;
  tone: number;
  reverse: boolean;
  trimStart: number;
  trimEnd: number;
  steps: boolean[];
  /** Per-step semitone offsets relative to C4 (base note 0) for Piano Roll melodies */
  notes: Record<number, number[]>;
  durationSec?: number;
}

export interface StudioProject {
  version: number;
  bpm: number;
  patternLength?: PatternLength;
  selectedTrackId: string;
  activeView: StudioView;
  keyboardOctave: number;
  metronomeEnabled?: boolean;
  tracks: Track[];
}

export interface PianoKey {
  midiOffset: number; // Semitones relative to C4 (0 = C4)
  label: string;      // e.g. "C4"
  ukLabel: string;    // e.g. "До"
  isBlack: boolean;
  shortcut?: string;
}
