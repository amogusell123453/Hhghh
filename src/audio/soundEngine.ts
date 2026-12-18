import {
  calculatePlaybackRate,
  mapToneToFilterHz,
  stepDurationSeconds,
} from './musicTheory';
import {
  clampPatternLength,
  getStepNoteOffsets,
  isTrackAudible,
} from './studioState';
import {
  type BuiltInSource,
  type StudioProject,
  type Track,
} from './types';
import { audioBufferToWavBlob } from './wavEncoder';

/**
 * Generates crisp built-in AudioBuffers using deterministic synthesis so the studio
 * works instantly out-of-the-box without network files or microphone permissions.
 */
function synthesizeBuiltInBuffer(
  ctx: BaseAudioContext,
  source: BuiltInSource
): AudioBuffer {
  const sr = ctx.sampleRate;

  if (source === 'kick') {
    const length = Math.floor(sr * 0.45);
    const buffer = ctx.createBuffer(1, length, sr);
    const data = buffer.getChannelData(0);
    let phase = 0;
    for (let i = 0; i < length; i += 1) {
      const t = i / sr;
      const freq = 46 + 135 * Math.exp(-t * 28);
      phase += (2 * Math.PI * freq) / sr;
      const env = Math.exp(-t * 7.5);
      const click = Math.exp(-t * 95) * 0.45;
      data[i] = Math.tanh((Math.sin(phase) * env + click) * 1.45) * 0.92;
    }
    return buffer;
  }

  if (source === 'snare') {
    const length = Math.floor(sr * 0.3);
    const buffer = ctx.createBuffer(1, length, sr);
    const data = buffer.getChannelData(0);
    let seed = 1337;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646 * 2 - 1;
    };
    let lastNoise = 0;
    for (let i = 0; i < length; i += 1) {
      const t = i / sr;
      const body = Math.sin(2 * Math.PI * (190 * Math.exp(-t * 14) + 120) * t) * Math.exp(-t * 22);
      const rawNoise = rand();
      const hp = rawNoise - lastNoise * 0.55;
      lastNoise = rawNoise;
      const snare = hp * Math.exp(-t * 14);
      data[i] = Math.tanh((body * 0.65 + snare * 0.72) * 1.35) * 0.85;
    }
    return buffer;
  }

  if (source === 'hihat') {
    const length = Math.floor(sr * 0.14);
    const buffer = ctx.createBuffer(1, length, sr);
    const data = buffer.getChannelData(0);
    let seed = 4242;
    const rand = () => {
      seed = (seed * 48271) % 2147483647;
      return (seed - 1) / 2147483646 * 2 - 1;
    };
    let prev = 0;
    let prev2 = 0;
    for (let i = 0; i < length; i += 1) {
      const t = i / sr;
      const noise = rand();
      // Simple bright high-pass shimmer
      const hp = noise - 0.85 * prev + 0.25 * prev2;
      prev2 = prev;
      prev = noise;
      const metallic =
        Math.sin(2 * Math.PI * 3400 * t) * 0.1 +
        Math.sin(2 * Math.PI * 5210 * t) * 0.08;
      const env = Math.exp(-t * 36);
      data[i] = Math.max(-1, Math.min(1, (hp * 0.5 + metallic) * env * 0.9));
    }
    return buffer;
  }

  // synth (warm electric pluck tuned to C4 = 261.63Hz)
  const length = Math.floor(sr * 0.65);
  const buffer = ctx.createBuffer(1, length, sr);
  const data = buffer.getChannelData(0);
  const baseFreq = 261.63;
  for (let i = 0; i < length; i += 1) {
    const t = i / sr;
    const attack = Math.min(1, t / 0.008);
    const env = attack * Math.exp(-t * 4.4);
    const harmonicEnv = Math.exp(-t * 7.5);
    const sig =
      Math.sin(2 * Math.PI * baseFreq * t) * 0.58 +
      Math.sin(2 * Math.PI * baseFreq * 2 * t) * 0.26 * harmonicEnv +
      Math.sin(2 * Math.PI * baseFreq * 3 * t) * 0.12 * harmonicEnv +
      Math.sin(2 * Math.PI * (baseFreq * 1.004) * t) * 0.2;
    data[i] = Math.tanh(sig * env * 1.2) * 0.82;
  }
  return buffer;
}

function createReversedBuffer(
  ctx: BaseAudioContext,
  source: AudioBuffer
): AudioBuffer {
  const reversed = ctx.createBuffer(
    source.numberOfChannels,
    source.length,
    source.sampleRate
  );
  for (let ch = 0; ch < source.numberOfChannels; ch += 1) {
    const src = source.getChannelData(ch);
    const dst = reversed.getChannelData(ch);
    for (let i = 0; i < src.length; i += 1) {
      dst[i] = src[src.length - 1 - i];
    }
  }
  return reversed;
}

export class SoundEngine {
  private ctx: AudioContext | null = null;
  private buffers = new Map<string, AudioBuffer>();
  private reversedBuffers = new Map<string, AudioBuffer>();
  private builtIns = new Map<BuiltInSource, AudioBuffer>();
  private delayNode: DelayNode | null = null;
  private delayFeedback: GainNode | null = null;
  private masterGain: GainNode | null = null;
  private analyser: AnalyserNode | null = null;
  private analyserData = new Uint8Array(64);

  ensureContext(): AudioContext {
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new AudioCtx();

      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = 0.88;

      const compressor = this.ctx.createDynamicsCompressor();
      compressor.threshold.value = -10;
      compressor.knee.value = 18;
      compressor.ratio.value = 4;
      compressor.attack.value = 0.005;
      compressor.release.value = 0.12;

      this.analyser = this.ctx.createAnalyser();
      this.analyser.fftSize = 128;
      this.analyserData = new Uint8Array(this.analyser.frequencyBinCount);

      this.delayNode = this.ctx.createDelay(1.0);
      this.delayNode.delayTime.value = 0.26;
      this.delayFeedback = this.ctx.createGain();
      this.delayFeedback.gain.value = 0.36;

      this.delayNode.connect(this.delayFeedback);
      this.delayFeedback.connect(this.delayNode);
      this.delayNode.connect(compressor);

      this.masterGain.connect(compressor);
      compressor.connect(this.analyser);
      this.analyser.connect(this.ctx.destination);
    }

    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    return this.ctx;
  }

  getOutputLevel(): number {
    if (!this.analyser) return 0;
    this.analyser.getByteTimeDomainData(this.analyserData);
    let maxDev = 0;
    for (let i = 0; i < this.analyserData.length; i += 1) {
      const dev = Math.abs((this.analyserData[i] - 128) / 128);
      if (dev > maxDev) maxDev = dev;
    }
    return Math.min(1, maxDev * 1.45);
  }

  playMetronomeClick(accent: boolean): void {
    const ctx = this.ensureContext();
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(accent ? 1320 : 880, now);
    osc.frequency.exponentialRampToValueAtTime(accent ? 660 : 440, now + 0.035);
    gain.gain.setValueAtTime(accent ? 0.22 : 0.12, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.05);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.055);
  }

  getTrackBuffer(track: Track): AudioBuffer {
    const ctx = this.ensureContext();
    if (track.source !== 'custom') {
      let buf = this.builtIns.get(track.source);
      if (!buf) {
        buf = synthesizeBuiltInBuffer(ctx, track.source);
        this.builtIns.set(track.source, buf);
      }
      return buf;
    }

    const custom = this.buffers.get(track.id);
    if (custom) return custom;

    // Safe fallback if a persisted custom clip hasn't loaded yet
    let synth = this.builtIns.get('synth');
    if (!synth) {
      synth = synthesizeBuiltInBuffer(ctx, 'synth');
      this.builtIns.set('synth', synth);
    }
    return synth;
  }

  getRawBuffer(trackId: string): AudioBuffer | null {
    return this.buffers.get(trackId) ?? null;
  }

  hasCustomBuffer(trackId: string): boolean {
    return this.buffers.has(trackId);
  }

  setCustomBuffer(trackId: string, buffer: AudioBuffer): void {
    this.buffers.set(trackId, buffer);
    this.reversedBuffers.delete(trackId);
  }

  removeCustomBuffer(trackId: string): void {
    this.buffers.delete(trackId);
    this.reversedBuffers.delete(trackId);
  }

  async decodeAudioBlob(blob: Blob): Promise<AudioBuffer> {
    const ctx = this.ensureContext();
    const arrayBuffer = await blob.arrayBuffer();
    return ctx.decodeAudioData(arrayBuffer.slice(0));
  }

  private getPlayableBuffer(ctx: BaseAudioContext, track: Track): AudioBuffer {
    const base =
      track.source === 'custom'
        ? this.buffers.get(track.id) ?? this.getTrackBuffer(track)
        : this.getTrackBuffer(track);

    if (!track.reverse) return base;

    const cacheKey = track.source === 'custom' ? track.id : `builtin-${track.source}`;
    let rev = this.reversedBuffers.get(cacheKey);
    if (!rev || rev.length !== base.length || rev.sampleRate !== base.sampleRate) {
      rev = createReversedBuffer(ctx, base);
      this.reversedBuffers.set(cacheKey, rev);
    }
    return rev;
  }

  playTrack(
    track: Track,
    noteOffset = 0,
    scheduledTime?: number
  ): void {
    const ctx = this.ensureContext();
    if (!this.masterGain || !this.delayNode) return;

    const startTime = scheduledTime ?? ctx.currentTime;
    const buffer = this.getPlayableBuffer(ctx, track);
    const rate = calculatePlaybackRate(track.pitchSemitones, noteOffset, track.speed);

    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.playbackRate.setValueAtTime(rate, startTime);

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(mapToneToFilterHz(track.tone), startTime);
    filter.Q.setValueAtTime(0.8, startTime);

    const gain = ctx.createGain();
    const trimStartSec = Math.max(0, Math.min(buffer.duration - 0.01, buffer.duration * track.trimStart));
    const trimEndSec = Math.max(trimStartSec + 0.02, Math.min(buffer.duration, buffer.duration * track.trimEnd));
    const sliceDuration = Math.max(0.02, trimEndSec - trimStartSec);
    const playDuration = sliceDuration / Math.max(0.25, rate);

    gain.gain.setValueAtTime(0.0001, startTime);
    gain.gain.linearRampToValueAtTime(Math.max(0.001, track.volume), startTime + 0.004);
    const fadeStart = startTime + Math.max(0.01, playDuration - Math.min(0.04, playDuration * 0.25));
    gain.gain.setValueAtTime(Math.max(0.001, track.volume), fadeStart);
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + playDuration + 0.015);

    source.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);

    if (track.echo > 0.01) {
      const send = ctx.createGain();
      send.gain.setValueAtTime(track.echo * 0.72, startTime);
      gain.connect(send);
      send.connect(this.delayNode);
    }

    source.start(startTime, trimStartSec, sliceDuration);
  }

  /**
   * Renders the full active pattern loop offline and returns a downloadable WAV Blob.
   */
  async renderLoopToWav(project: StudioProject, loops = 2): Promise<Blob> {
    const sampleRate = 44100;
    const activeSteps = clampPatternLength(project.patternLength);
    const stepDur = stepDurationSeconds(project.bpm);
    const totalDuration = stepDur * activeSteps * loops + 0.85; // tail for echo
    const offline = new OfflineAudioContext(2, Math.ceil(sampleRate * totalDuration), sampleRate);

    const master = offline.createGain();
    master.gain.value = 0.85;

    const compressor = offline.createDynamicsCompressor();
    compressor.threshold.value = -8;
    compressor.ratio.value = 4;

    const delay = offline.createDelay(1.0);
    delay.delayTime.value = Math.min(0.45, stepDur * 3);
    const feedback = offline.createGain();
    feedback.gain.value = 0.34;
    delay.connect(feedback);
    feedback.connect(delay);
    delay.connect(compressor);

    master.connect(compressor);
    compressor.connect(offline.destination);

    // Pre-build buffers in offline context sample rate
    const builtInCache = new Map<BuiltInSource, AudioBuffer>();
    const getOfflineBuffer = (track: Track): AudioBuffer => {
      if (track.source !== 'custom') {
        let b = builtInCache.get(track.source);
        if (!b) {
          b = synthesizeBuiltInBuffer(offline, track.source);
          builtInCache.set(track.source, b);
        }
        return track.reverse ? createReversedBuffer(offline, b) : b;
      }

      const raw = this.buffers.get(track.id);
      if (!raw) {
        let fallback = builtInCache.get('synth');
        if (!fallback) {
          fallback = synthesizeBuiltInBuffer(offline, 'synth');
          builtInCache.set('synth', fallback);
        }
        return track.reverse ? createReversedBuffer(offline, fallback) : fallback;
      }

      // Copy into an OfflineAudioContext-compatible AudioBuffer
      const copy = offline.createBuffer(raw.numberOfChannels, raw.length, raw.sampleRate);
      for (let ch = 0; ch < raw.numberOfChannels; ch += 1) {
        copy.getChannelData(ch).set(raw.getChannelData(ch));
      }
      return track.reverse ? createReversedBuffer(offline, copy) : copy;
    };

    for (let loop = 0; loop < loops; loop += 1) {
      for (let step = 0; step < activeSteps; step += 1) {
        const stepTime = (loop * activeSteps + step) * stepDur;
        for (const track of project.tracks) {
          if (!isTrackAudible(track, project.tracks)) continue;
          const noteOffsets = getStepNoteOffsets(track, step);
          if (noteOffsets.length === 0) continue;

          const buffer = getOfflineBuffer(track);
          const trimStartSec = Math.max(0, Math.min(buffer.duration - 0.01, buffer.duration * track.trimStart));
          const trimEndSec = Math.max(trimStartSec + 0.02, Math.min(buffer.duration, buffer.duration * track.trimEnd));
          const sliceDuration = Math.max(0.02, trimEndSec - trimStartSec);

          for (const offset of noteOffsets) {
            const rate = calculatePlaybackRate(track.pitchSemitones, offset, track.speed);
            const src = offline.createBufferSource();
            src.buffer = buffer;
            src.playbackRate.setValueAtTime(rate, stepTime);

            const filter = offline.createBiquadFilter();
            filter.type = 'lowpass';
            filter.frequency.setValueAtTime(mapToneToFilterHz(track.tone), stepTime);

            const gain = offline.createGain();
            const playDuration = sliceDuration / Math.max(0.25, rate);
            gain.gain.setValueAtTime(0.0001, stepTime);
            gain.gain.linearRampToValueAtTime(Math.max(0.001, track.volume), stepTime + 0.004);
            const fadeStart = stepTime + Math.max(0.01, playDuration - Math.min(0.04, playDuration * 0.25));
            gain.gain.setValueAtTime(Math.max(0.001, track.volume), fadeStart);
            gain.gain.exponentialRampToValueAtTime(0.0001, stepTime + playDuration + 0.015);

            src.connect(filter);
            filter.connect(gain);
            gain.connect(master);

            if (track.echo > 0.01) {
              const send = offline.createGain();
              send.gain.setValueAtTime(track.echo * 0.72, stepTime);
              gain.connect(send);
              send.connect(delay);
            }

            src.start(stepTime, trimStartSec, sliceDuration);
          }
        }
      }
    }

    const rendered = await offline.startRendering();
    return audioBufferToWavBlob(rendered);
  }
}

export const soundEngine = new SoundEngine();
