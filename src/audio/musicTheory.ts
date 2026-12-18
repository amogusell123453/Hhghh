import { MAX_BPM, MAX_PITCH, MIN_BPM, MIN_PITCH, type PianoKey } from './types';

const NOTE_NAMES_INTL = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'] as const;
const NOTE_NAMES_UK = ['До', 'До♯', 'Ре', 'Ре♯', 'Мі', 'Фа', 'Фа♯', 'Соль', 'Соль♯', 'Ля', 'Ля♯', 'Сі'] as const;
const IS_BLACK_SEMITONE = [false, true, false, true, false, false, true, false, true, false, true, false] as const;

export function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, value));
}

export function clampBpm(bpm: number): number {
  return Math.round(clamp(bpm, MIN_BPM, MAX_BPM));
}

export function clampPitch(semitones: number): number {
  return Math.round(clamp(semitones, MIN_PITCH, MAX_PITCH));
}

export function clampTrimRange(start: number, end: number): { trimStart: number; trimEnd: number } {
  const safeStart = clamp(start, 0, 0.92);
  const safeEnd = clamp(end, safeStart + 0.08, 1);
  return {
    trimStart: Number(safeStart.toFixed(3)),
    trimEnd: Number(safeEnd.toFixed(3)),
  };
}

/**
 * Converts semitone shift and speed multiplier into Web Audio playbackRate.
 */
export function calculatePlaybackRate(
  pitchSemitones: number,
  noteOffset = 0,
  speed = 1
): number {
  const totalSemitones = clamp(pitchSemitones + noteOffset, -36, 36);
  const pitchRate = Math.pow(2, totalSemitones / 12);
  return pitchRate * clamp(speed, 0.25, 4);
}

/**
 * Returns approximate frequency in Hz relative to A4 = 440Hz.
 * midiOffset 0 corresponds to C4 (MIDI 60).
 */
export function midiOffsetToFrequency(midiOffset: number): number {
  const midiNote = 60 + midiOffset;
  return Number((440 * Math.pow(2, (midiNote - 69) / 12)).toFixed(2));
}

/**
 * Formats a semitone offset relative to C4 into international and Ukrainian note labels.
 */
export function formatNoteName(midiOffset: number): { label: string; ukLabel: string; isBlack: boolean } {
  const midiNote = 60 + Math.round(midiOffset);
  const octave = Math.floor(midiNote / 12) - 1;
  const semitone = ((midiNote % 12) + 12) % 12;
  return {
    label: `${NOTE_NAMES_INTL[semitone]}${octave}`,
    ukLabel: `${NOTE_NAMES_UK[semitone]}${octave}`,
    isBlack: IS_BLACK_SEMITONE[semitone],
  };
}

export function formatPitchBadge(semitones: number): string {
  const rounded = Math.round(semitones);
  if (rounded === 0) return '0 пт';
  return rounded > 0 ? `+${rounded} пт` : `${rounded} пт`;
}

export function stepDurationSeconds(bpm: number): number {
  const safeBpm = clampBpm(bpm);
  return 60 / safeBpm / 4; // 16th note
}

export function mapToneToFilterHz(tone: number): number {
  const t = clamp(tone, 0, 1);
  // Exponential curve from 240Hz (dark/muffled) to 18000Hz (wide open)
  return Math.round(240 * Math.pow(18000 / 240, t));
}

const KEYBOARD_SHORTCUTS: Record<number, string> = {
  0: 'A',
  1: 'W',
  2: 'S',
  3: 'E',
  4: 'D',
  5: 'F',
  6: 'T',
  7: 'G',
  8: 'Y',
  9: 'H',
  10: 'U',
  11: 'J',
  12: 'K',
  13: 'O',
  14: 'L',
  15: 'P',
  16: ';',
};

/**
 * Generates an interactive 1.5-octave keyboard (17 keys: C to E next octave).
 */
export function buildPianoKeys(baseOctaveShift = 0): PianoKey[] {
  const baseOffset = clamp(Math.round(baseOctaveShift), -2, 2) * 12;
  const keys: PianoKey[] = [];
  for (let i = 0; i <= 16; i += 1) {
    const midiOffset = baseOffset + i;
    const info = formatNoteName(midiOffset);
    keys.push({
      midiOffset,
      label: info.label,
      ukLabel: info.ukLabel,
      isBlack: info.isBlack,
      shortcut: KEYBOARD_SHORTCUTS[i],
    });
  }
  return keys;
}

/**
 * Generates a wide continuous keyboard (default C3 to E5: 29 keys, 17 white + 12 black)
 * so users see low, middle, and high notes at once with no octave switching required.
 */
export function buildWidePianoKeys(lowOffset = -12, highOffset = 16): PianoKey[] {
  const keys: PianoKey[] = [];
  for (let offset = lowOffset; offset <= highOffset; offset += 1) {
    const info = formatNoteName(offset);
    keys.push({
      midiOffset: offset,
      label: info.label,
      ukLabel: info.ukLabel,
      isBlack: info.isBlack,
      shortcut: offset >= 0 && offset <= 16 ? KEYBOARD_SHORTCUTS[offset] : undefined,
    });
  }
  return keys;
}

/**
 * Piano roll rows ordered top (highest note) to bottom (lowest note).
 */
export function buildPianoRollRows(lowOffset = -5, highOffset = 12): Array<{
  midiOffset: number;
  label: string;
  ukLabel: string;
  isBlack: boolean;
}> {
  const rows = [];
  for (let offset = highOffset; offset >= lowOffset; offset -= 1) {
    const info = formatNoteName(offset);
    rows.push({
      midiOffset: offset,
      ...info,
    });
  }
  return rows;
}

export function formatDuration(seconds: number): string {
  const safe = Math.max(0, Number.isFinite(seconds) ? seconds : 0);
  const mins = Math.floor(safe / 60);
  const secs = Math.floor(safe % 60);
  const tenths = Math.floor((safe * 10) % 10);
  if (mins > 0) {
    return `${mins}:${String(secs).padStart(2, '0')}.${tenths}`;
  }
  return `${secs}.${tenths} с`;
}
