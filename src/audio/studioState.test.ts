import test from 'node:test';
import assert from 'node:assert/strict';
import {
  addTrackToProject,
  clampPatternLength,
  clearAllPatterns,
  countActiveNotesInTrack,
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
  shiftTrackNotes,
  togglePianoRollNote,
  toggleTrackSolo,
  toggleTrackStep,
  updateTrackProps,
} from './studioState';

test('default project initializes with 4 tracks and 64 playable steps', () => {
  const proj = createDefaultProject();
  assert.equal(proj.tracks.length, 4);
  assert.equal(proj.bpm, 112);
  assert.equal(proj.patternLength, 64);
  assert.equal(proj.tracks[0].steps.length, 64);
  assert.ok(countActiveNotesInTrack(proj.tracks[0], 64) >= 16);
  assert.ok(countActiveNotesInTrack(proj.tracks[3], 64) >= 16);
});

test('clampPatternLength enforces valid step lengths', () => {
  assert.equal(clampPatternLength(16), 16);
  assert.equal(clampPatternLength(32), 32);
  assert.equal(clampPatternLength(64), 64);
  assert.equal(clampPatternLength(999), 64);
  assert.equal(clampPatternLength(undefined), 64);
});

test('toggleTrackStep turns steps on and off cleanly', () => {
  const proj = createDefaultProject();
  const synth = proj.tracks[3];
  const off = toggleTrackStep(synth, 0);
  assert.equal(off.steps[0], false);
  assert.equal(off.notes[0], undefined);

  const on = toggleTrackStep(off, 0);
  assert.equal(on.steps[0], true);
  assert.deepEqual(on.notes[0], [0]);
});

test('togglePianoRollNote adds and removes specific pitches on a step including bar 4', () => {
  const proj = createDefaultProject();
  const kick = proj.tracks[0];
  const withNote = togglePianoRollNote(kick, 52, 7);
  assert.equal(withNote.steps[52], true);
  assert.deepEqual(getStepNoteOffsets(withNote, 52), [7]);

  const withChord = togglePianoRollNote(withNote, 52, 4);
  assert.deepEqual(getStepNoteOffsets(withChord, 52), [4, 7]);

  const removed = togglePianoRollNote(withChord, 52, 7);
  assert.deepEqual(getStepNoteOffsets(removed, 52), [4]);
});

test('shiftTrackNotes clamps within -12..+12 semitones', () => {
  const track = createDefaultProject().tracks[0];
  assert.equal(shiftTrackNotes(track, 5).pitchSemitones, 5);
  assert.equal(shiftTrackNotes(track, 40).pitchSemitones, 12);
  assert.equal(shiftTrackNotes(track, -30).pitchSemitones, -12);
});

test('updateTrackProps clamps effects and preserves non-empty names', () => {
  const track = createDefaultProject().tracks[0];
  const updated = updateTrackProps(track, {
    name: '   ',
    volume: 1.8,
    echo: -0.5,
    speed: 3,
  });
  assert.equal(updated.name, 'Бочка');
  assert.equal(updated.volume, 1);
  assert.equal(updated.echo, 0);
  assert.equal(updated.speed, 2);
});

test('solo and fillTrackEveryNSteps behave accurately across 16 and 64 steps', () => {
  const proj = createDefaultProject();
  const soloed = toggleTrackSolo(proj.tracks, 'track-kick');
  assert.equal(isTrackAudible(soloed[0], soloed), true);
  assert.equal(isTrackAudible(soloed[1], soloed), false);

  const filled4All = fillTrackEveryNSteps(proj.tracks[0], 4, 0, 64);
  assert.equal(filled4All.steps.filter(Boolean).length, 16);
  assert.equal(filled4All.steps[0], true);
  assert.equal(filled4All.steps[16], true);
  assert.equal(filled4All.steps[32], true);
  assert.equal(filled4All.steps[60], true);

  const filled2Bar1 = fillTrackEveryNSteps(proj.tracks[2], 2, 0, 16);
  assert.equal(filled2Bar1.steps.slice(0, 16).filter(Boolean).length, 8);
});

test('setStepNote and getPrimaryStepNote enable one-click step pitch editing', () => {
  const kick = createDefaultProject().tracks[0];
  assert.equal(getPrimaryStepNote(kick, 1), null);
  assert.equal(getPrimaryStepNote(kick, 0), 0);

  const updated = setStepNote(kick, 41, 7);
  assert.equal(updated.steps[41], true);
  assert.equal(getPrimaryStepNote(updated, 41), 7);

  const shifted = setStepNote(updated, 41, -5);
  assert.equal(getPrimaryStepNote(shifted, 41), -5);
  assert.deepEqual(shifted.notes[41], [-5]);
});

test('adding, removing, and clearing tracks work deterministically', () => {
  let proj = createDefaultProject();
  const custom = createCustomTrack('custom-1', 'Мій голос', 2.4);
  proj = addTrackToProject(proj, custom);
  assert.equal(proj.tracks.length, 5);
  assert.equal(proj.selectedTrackId, 'custom-1');

  proj = clearAllPatterns(proj);
  for (const t of proj.tracks) {
    assert.equal(countActiveNotesInTrack(t), 0);
  }

  proj = removeTrackFromProject(proj, 'custom-1');
  assert.equal(proj.tracks.length, 4);
  assert.notEqual(proj.selectedTrackId, 'custom-1');
});

test('serializeProject and deserializeProject roundtrip and migrate legacy 16-step JSON', () => {
  const proj = createDefaultProject();
  proj.bpm = 128;
  proj.patternLength = 32;
  proj.metronomeEnabled = true;
  proj.tracks[3] = shiftTrackNotes(proj.tracks[3], 4);
  const raw = serializeProject(proj);
  const restored = deserializeProject(raw);
  assert.equal(restored.bpm, 128);
  assert.equal(restored.patternLength, 32);
  assert.equal(restored.metronomeEnabled, true);
  assert.equal(restored.tracks[3].pitchSemitones, 4);

  const legacy = JSON.stringify({
    version: 1,
    bpm: 100,
    selectedTrackId: 'legacy-1',
    activeView: 'sequencer',
    keyboardOctave: 0,
    tracks: [
      {
        id: 'legacy-1',
        name: 'Старий біт',
        source: 'kick',
        steps: [true, false, false, false, true, false, false, false, true, false, false, false, true, false, false, false],
        notes: { 0: [0] },
      },
    ],
  });
  const migrated = deserializeProject(legacy);
  assert.equal(migrated.patternLength, 64);
  assert.equal(migrated.tracks[0].steps.length, 64);
  assert.equal(migrated.tracks[0].steps[0], true);
  assert.equal(migrated.tracks[0].steps[12], true);
  assert.equal(migrated.tracks[0].steps[16], false);

  const fallback = deserializeProject('{not valid json');
  assert.equal(fallback.tracks.length, 4);
  assert.equal(fallback.patternLength, 64);
});
