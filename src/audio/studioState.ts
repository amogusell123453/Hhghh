import { clamp, clampBpm, clampPitch, clampTrimRange } from './musicTheory';
import {
  DEFAULT_PATTERN_LENGTH,
  MAX_TRACKS,
  STEP_COUNT,
  TRACK_COLORS,
  type PatternLength,
  type StudioProject,
  type Track,
} from './types';

export const STORAGE_KEY = 'tonstudio_project_v1';

export function clampPatternLength(len?: number): PatternLength {
  if (len === 16 || len === 32 || len === 64) return len;
  return DEFAULT_PATTERN_LENGTH;
}

function emptySteps(): boolean[] {
  return Array.from({ length: STEP_COUNT }, () => false);
}

function stepsFromIndices(indices: number[]): boolean[] {
  const arr = emptySteps();
  for (const idx of indices) {
    if (idx >= 0 && idx < STEP_COUNT) arr[idx] = true;
  }
  return arr;
}

export function createDefaultProject(): StudioProject {
  const synthNotes: Record<number, number[]> = {
    0: [0], 3: [4], 6: [7], 10: [12], 14: [7],
    16: [-3], 19: [0], 22: [4], 26: [9], 30: [4],
    32: [-7], 35: [-3], 38: [0], 42: [5], 46: [0],
    48: [-5], 51: [-1], 54: [2], 58: [7], 60: [4], 62: [2],
  };

  const kickSteps = [
    0, 4, 8, 12,
    16, 20, 24, 28,
    32, 36, 40, 44,
    48, 52, 56, 60, 62,
  ];
  const snareSteps = [4, 12, 20, 28, 36, 44, 52, 60, 63];
  const hihatSteps: number[] = [];
  for (let i = 0; i < 64; i += 2) hihatSteps.push(i);
  hihatSteps.push(59, 61, 63);

  const tracks: Track[] = [
    {
      id: 'track-kick',
      name: 'Бочка',
      source: 'kick',
      muted: false,
      solo: false,
      color: TRACK_COLORS[3],
      pitchSemitones: 0,
      speed: 1,
      volume: 0.9,
      echo: 0,
      tone: 0.95,
      reverse: false,
      trimStart: 0,
      trimEnd: 1,
      steps: stepsFromIndices(kickSteps),
      notes: {},
      durationSec: 0.45,
    },
    {
      id: 'track-snare',
      name: 'Снейр',
      source: 'snare',
      muted: false,
      solo: false,
      color: TRACK_COLORS[1],
      pitchSemitones: 0,
      speed: 1,
      volume: 0.78,
      echo: 0.08,
      tone: 0.9,
      reverse: false,
      trimStart: 0,
      trimEnd: 1,
      steps: stepsFromIndices(snareSteps),
      notes: {},
      durationSec: 0.3,
    },
    {
      id: 'track-hihat',
      name: 'Хет',
      source: 'hihat',
      muted: false,
      solo: false,
      color: TRACK_COLORS[2],
      pitchSemitones: 0,
      speed: 1,
      volume: 0.55,
      echo: 0,
      tone: 1,
      reverse: false,
      trimStart: 0,
      trimEnd: 1,
      steps: stepsFromIndices(hihatSteps),
      notes: {},
      durationSec: 0.14,
    },
    {
      id: 'track-synth',
      name: 'Синт',
      source: 'synth',
      muted: false,
      solo: false,
      color: TRACK_COLORS[0],
      pitchSemitones: 0,
      speed: 1,
      volume: 0.72,
      echo: 0.22,
      tone: 0.85,
      reverse: false,
      trimStart: 0,
      trimEnd: 1,
      steps: stepsFromIndices(Object.keys(synthNotes).map(Number)),
      notes: synthNotes,
      durationSec: 0.65,
    },
  ];

  return {
    version: 2,
    bpm: 112,
    patternLength: DEFAULT_PATTERN_LENGTH,
    selectedTrackId: 'track-synth',
    activeView: 'sequencer',
    keyboardOctave: 0,
    metronomeEnabled: false,
    tracks,
  };
}

export function toggleTrackStep(track: Track, stepIndex: number): Track {
  if (stepIndex < 0 || stepIndex >= STEP_COUNT) return track;
  const nextSteps = [...track.steps];
  const willEnable = !nextSteps[stepIndex];
  nextSteps[stepIndex] = willEnable;

  const nextNotes = { ...track.notes };
  if (!willEnable) {
    delete nextNotes[stepIndex];
  } else if (!nextNotes[stepIndex] || nextNotes[stepIndex].length === 0) {
    // Keep empty for drum hits or default note 0 for melodic
    if (track.source === 'synth') {
      nextNotes[stepIndex] = [0];
    }
  }

  return {
    ...track,
    steps: nextSteps,
    notes: nextNotes,
  };
}

export function togglePianoRollNote(track: Track, stepIndex: number, midiOffset: number): Track {
  if (stepIndex < 0 || stepIndex >= STEP_COUNT) return track;
  const existing = track.notes[stepIndex] ? [...track.notes[stepIndex]] : [];
  const idx = existing.indexOf(midiOffset);
  const nextNotes = { ...track.notes };
  const nextSteps = [...track.steps];

  if (idx >= 0) {
    existing.splice(idx, 1);
    if (existing.length === 0) {
      delete nextNotes[stepIndex];
      nextSteps[stepIndex] = false;
    } else {
      nextNotes[stepIndex] = existing;
      nextSteps[stepIndex] = true;
    }
  } else {
    existing.push(midiOffset);
    existing.sort((a, b) => a - b);
    nextNotes[stepIndex] = existing;
    nextSteps[stepIndex] = true;
  }

  return {
    ...track,
    steps: nextSteps,
    notes: nextNotes,
  };
}

export function shiftTrackNotes(track: Track, deltaSemitones: number): Track {
  const nextPitch = clampPitch(track.pitchSemitones + deltaSemitones);
  return {
    ...track,
    pitchSemitones: nextPitch,
  };
}

export function updateTrackProps(track: Track, patch: Partial<Track>): Track {
  const next: Track = { ...track, ...patch };
  next.pitchSemitones = clampPitch(next.pitchSemitones);
  next.speed = Number(clamp(next.speed, 0.5, 2).toFixed(2));
  next.volume = Number(clamp(next.volume, 0, 1).toFixed(2));
  next.echo = Number(clamp(next.echo, 0, 0.85).toFixed(2));
  next.tone = Number(clamp(next.tone, 0, 1).toFixed(2));
  const trimmed = clampTrimRange(next.trimStart, next.trimEnd);
  next.trimStart = trimmed.trimStart;
  next.trimEnd = trimmed.trimEnd;
  next.name = next.name.trim().slice(0, 28) || track.name;
  return next;
}

export function clearTrackPattern(track: Track): Track {
  return {
    ...track,
    steps: emptySteps(),
    notes: {},
  };
}

export function countActiveNotesInTrack(track: Track, stepCount = STEP_COUNT): number {
  const limit = Math.min(STEP_COUNT, Math.max(1, stepCount));
  let count = 0;
  for (let i = 0; i < limit; i += 1) {
    const notesAtStep = track.notes[i];
    if (notesAtStep && notesAtStep.length > 0) {
      count += notesAtStep.length;
    } else if (track.steps[i]) {
      count += 1;
    }
  }
  return count;
}

export function getStepNoteOffsets(track: Track, stepIndex: number): number[] {
  const notesAtStep = track.notes[stepIndex];
  if (notesAtStep && notesAtStep.length > 0) return notesAtStep;
  if (track.steps[stepIndex]) return [0];
  return [];
}

export function getPrimaryStepNote(track: Track, stepIndex: number): number | null {
  const offsets = getStepNoteOffsets(track, stepIndex);
  return offsets.length > 0 ? offsets[0] : null;
}

export function setStepNote(track: Track, stepIndex: number, midiOffset: number): Track {
  if (stepIndex < 0 || stepIndex >= STEP_COUNT) return track;
  const safeOffset = Math.round(clamp(midiOffset, -24, 24));
  const nextSteps = [...track.steps];
  nextSteps[stepIndex] = true;
  const nextNotes = {
    ...track.notes,
    [stepIndex]: [safeOffset],
  };
  return {
    ...track,
    steps: nextSteps,
    notes: nextNotes,
  };
}

export function isTrackAudible(track: Track, allTracks: Track[]): boolean {
  const anySolo = allTracks.some((t) => Boolean(t.solo));
  if (anySolo) return Boolean(track.solo);
  return !track.muted;
}

export function toggleTrackSolo(tracks: Track[], trackId: string): Track[] {
  return tracks.map((t) =>
    t.id === trackId ? { ...t, solo: !t.solo } : t
  );
}

export function fillTrackEveryNSteps(
  track: Track,
  interval: number,
  offset = 0,
  stepCount = STEP_COUNT
): Track {
  const limit = Math.min(STEP_COUNT, Math.max(1, stepCount));
  const safeInterval = Math.max(1, Math.min(limit, Math.round(interval)));
  const nextSteps = Array.from({ length: STEP_COUNT }, (_, idx) => {
    if (idx >= limit) return Boolean(track.steps[idx]);
    return (idx - offset + limit) % safeInterval === 0;
  });
  const nextNotes: Record<number, number[]> = {};
  for (const [k, v] of Object.entries(track.notes)) {
    const idx = Number(k);
    if (idx >= limit && v?.length) {
      nextNotes[idx] = [...v];
    }
  }
  if (track.source === 'synth') {
    for (let i = 0; i < limit; i += 1) {
      if (nextSteps[i]) {
        nextNotes[i] = track.notes[i]?.length ? [...track.notes[i]] : [0];
      }
    }
  }
  return {
    ...track,
    steps: nextSteps,
    notes: nextNotes,
  };
}

export function createCustomTrack(
  id: string,
  name: string,
  durationSec?: number,
  colorIndex = 4
): Track {
  return {
    id,
    name: name.trim().slice(0, 28) || 'Мій звук',
    source: 'custom',
    muted: false,
    solo: false,
    color: TRACK_COLORS[colorIndex % TRACK_COLORS.length],
    pitchSemitones: 0,
    speed: 1,
    volume: 0.9,
    echo: 0.1,
    tone: 1,
    reverse: false,
    trimStart: 0,
    trimEnd: 1,
    steps: stepsFromIndices([0, 8]),
    notes: {},
    durationSec,
  };
}

export function addTrackToProject(project: StudioProject, track: Track): StudioProject {
  if (project.tracks.length >= MAX_TRACKS) return project;
  return {
    ...project,
    tracks: [...project.tracks, track],
    selectedTrackId: track.id,
  };
}

export function removeTrackFromProject(project: StudioProject, trackId: string): StudioProject {
  const target = project.tracks.find((t) => t.id === trackId);
  if (!target || project.tracks.length <= 1) return project;
  const remaining = project.tracks.filter((t) => t.id !== trackId);
  const selectedTrackId =
    project.selectedTrackId === trackId ? remaining[0].id : project.selectedTrackId;
  return {
    ...project,
    tracks: remaining,
    selectedTrackId,
  };
}

export function clearAllPatterns(project: StudioProject): StudioProject {
  return {
    ...project,
    tracks: project.tracks.map(clearTrackPattern),
  };
}

export function serializeProject(project: StudioProject): string {
  return JSON.stringify(project);
}

export function deserializeProject(raw: string | null): StudioProject {
  if (!raw) return createDefaultProject();
  try {
    const parsed = JSON.parse(raw) as Partial<StudioProject>;
    if (!parsed || !Array.isArray(parsed.tracks) || parsed.tracks.length === 0) {
      return createDefaultProject();
    }

    const tracks: Track[] = parsed.tracks.slice(0, MAX_TRACKS).map((item, idx) => {
      const steps = Array.isArray(item.steps)
        ? Array.from({ length: STEP_COUNT }, (_, s) => Boolean(item.steps?.[s]))
        : emptySteps();

      const notes: Record<number, number[]> = {};
      if (item.notes && typeof item.notes === 'object') {
        for (const [key, val] of Object.entries(item.notes)) {
          const stepNum = Number(key);
          if (stepNum >= 0 && stepNum < STEP_COUNT && Array.isArray(val)) {
            const validNotes = val
              .map((n) => Number(n))
              .filter((n) => Number.isFinite(n) && n >= -24 && n <= 24);
            if (validNotes.length > 0) {
              notes[stepNum] = Array.from(new Set(validNotes)).sort((a, b) => a - b);
            }
          }
        }
      }

      const trimmed = clampTrimRange(
        typeof item.trimStart === 'number' ? item.trimStart : 0,
        typeof item.trimEnd === 'number' ? item.trimEnd : 1
      );

      const source =
        item.source === 'kick' ||
        item.source === 'snare' ||
        item.source === 'hihat' ||
        item.source === 'synth' ||
        item.source === 'custom'
          ? item.source
          : 'custom';

      return {
        id: typeof item.id === 'string' && item.id ? item.id : `track-${idx}`,
        name: typeof item.name === 'string' && item.name.trim() ? item.name.slice(0, 28) : `Звук ${idx + 1}`,
        source,
        muted: Boolean(item.muted),
        solo: Boolean(item.solo),
        color:
          typeof item.color === 'string' && item.color.startsWith('#')
            ? item.color
            : TRACK_COLORS[idx % TRACK_COLORS.length],
        pitchSemitones: clampPitch(typeof item.pitchSemitones === 'number' ? item.pitchSemitones : 0),
        speed: Number(clamp(typeof item.speed === 'number' ? item.speed : 1, 0.5, 2).toFixed(2)),
        volume: Number(clamp(typeof item.volume === 'number' ? item.volume : 0.85, 0, 1).toFixed(2)),
        echo: Number(clamp(typeof item.echo === 'number' ? item.echo : 0, 0, 0.85).toFixed(2)),
        tone: Number(clamp(typeof item.tone === 'number' ? item.tone : 1, 0, 1).toFixed(2)),
        reverse: Boolean(item.reverse),
        trimStart: trimmed.trimStart,
        trimEnd: trimmed.trimEnd,
        steps,
        notes,
        durationSec: typeof item.durationSec === 'number' ? item.durationSec : undefined,
      };
    });

    const selectedTrackId = tracks.some((t) => t.id === parsed.selectedTrackId)
      ? (parsed.selectedTrackId as string)
      : tracks[0].id;

    const activeView =
      parsed.activeView === 'sequencer' ||
      parsed.activeView === 'pianoRoll' ||
      parsed.activeView === 'mixer' ||
      parsed.activeView === 'record'
        ? parsed.activeView
        : 'sequencer';

    return {
      version: 2,
      bpm: clampBpm(typeof parsed.bpm === 'number' ? parsed.bpm : 112),
      patternLength: clampPatternLength(parsed.patternLength),
      selectedTrackId,
      activeView,
      keyboardOctave: Math.round(
        clamp(typeof parsed.keyboardOctave === 'number' ? parsed.keyboardOctave : 0, -2, 2)
      ),
      metronomeEnabled: Boolean(parsed.metronomeEnabled),
      tracks,
    };
  } catch {
    return createDefaultProject();
  }
}
