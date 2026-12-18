import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildPianoKeys,
  buildPianoRollRows,
  calculatePlaybackRate,
  clampBpm,
  clampPitch,
  clampTrimRange,
  formatDuration,
  formatNoteName,
  formatPitchBadge,
  mapToneToFilterHz,
  midiOffsetToFrequency,
  stepDurationSeconds,
} from './musicTheory';
import { computeWaveformPeaks, encodeWavFromChannels, getBuiltInPreviewPeaks } from './wavEncoder';

test('calculatePlaybackRate handles semitones and octaves accurately', () => {
  assert.equal(calculatePlaybackRate(0, 0, 1), 1);
  assert.ok(Math.abs(calculatePlaybackRate(12, 0, 1) - 2) < 0.0001);
  assert.ok(Math.abs(calculatePlaybackRate(-12, 0, 1) - 0.5) < 0.0001);
  assert.ok(Math.abs(calculatePlaybackRate(5, 7, 1.5) - 3) < 0.0001);
});

test('midiOffsetToFrequency returns standard pitches', () => {
  assert.ok(Math.abs(midiOffsetToFrequency(9) - 440) < 0.01); // A4
  assert.ok(Math.abs(midiOffsetToFrequency(0) - 261.63) < 0.05); // C4
});

test('formatNoteName returns both international and Ukrainian labels', () => {
  const c4 = formatNoteName(0);
  assert.equal(c4.label, 'C4');
  assert.equal(c4.ukLabel, 'До4');
  assert.equal(c4.isBlack, false);

  const cSharp4 = formatNoteName(1);
  assert.equal(cSharp4.label, 'C#4');
  assert.equal(cSharp4.ukLabel, 'До♯4');
  assert.equal(cSharp4.isBlack, true);
});

test('clamping helpers bound BPM, pitch, and trim ranges', () => {
  assert.equal(clampBpm(20), 60);
  assert.equal(clampBpm(300), 180);
  assert.equal(clampPitch(-25), -12);
  assert.equal(clampPitch(20), 12);

  const trim = clampTrimRange(0.9, 0.2);
  assert.ok(trim.trimEnd - trim.trimStart >= 0.08 - 1e-9);
});

test('formatPitchBadge and formatDuration display clean Ukrainian strings', () => {
  assert.equal(formatPitchBadge(0), '0 пт');
  assert.equal(formatPitchBadge(5), '+5 пт');
  assert.equal(formatPitchBadge(-3), '-3 пт');
  assert.equal(formatDuration(4.26), '4.2 с');
  assert.equal(formatDuration(65.5), '1:05.5');
});

test('buildPianoKeys and buildPianoRollRows return expected structures', () => {
  const keys = buildPianoKeys(0);
  assert.equal(keys.length, 17);
  assert.equal(keys[0].label, 'C4');
  assert.equal(keys[0].shortcut, 'A');

  const rows = buildPianoRollRows(-5, 12);
  assert.equal(rows.length, 18);
  assert.ok(rows[0].midiOffset > rows[rows.length - 1].midiOffset);
});

test('stepDurationSeconds and mapToneToFilterHz produce sane values', () => {
  assert.equal(stepDurationSeconds(120), 0.125);
  assert.equal(mapToneToFilterHz(0), 240);
  assert.equal(mapToneToFilterHz(1), 18000);
});

test('encodeWavFromChannels writes a valid RIFF WAVE header', () => {
  const mono = new Float32Array([0, 0.5, -0.5, 0.25]);
  const wav = encodeWavFromChannels([mono], 44100);
  assert.equal(wav.byteLength, 44 + mono.length * 2);
  const view = new DataView(wav);
  const header = String.fromCharCode(
    view.getUint8(0),
    view.getUint8(1),
    view.getUint8(2),
    view.getUint8(3)
  );
  assert.equal(header, 'RIFF');
  assert.equal(view.getUint16(22, true), 1);
  assert.equal(view.getUint32(24, true), 44100);
});

test('computeWaveformPeaks normalizes values between 0 and 1', () => {
  const peaks = computeWaveformPeaks(new Float32Array([0, 0.2, -0.8, 0.4]), 4);
  assert.equal(peaks.length, 4);
  assert.equal(Math.max(...peaks), 1);
});

test('getBuiltInPreviewPeaks returns deterministic bounded arrays for all built-in sounds', () => {
  for (const src of ['kick', 'snare', 'hihat', 'synth'] as const) {
    const peaks = getBuiltInPreviewPeaks(src, 32);
    assert.equal(peaks.length, 32);
    assert.ok(peaks.every((p) => p >= 0 && p <= 1));
  }
});
