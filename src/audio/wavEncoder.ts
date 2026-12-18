/**
 * Encodes interleaved PCM 16-bit WAV bytes from floating-point mono/stereo channel arrays.
 * Pure function usable in both Node unit tests and browser export/storage.
 */
export function encodeWavFromChannels(
  channels: Float32Array[],
  sampleRate: number
): ArrayBuffer {
  const numChannels = Math.max(1, channels.length);
  const frameCount = channels[0]?.length ?? 0;
  const bytesPerSample = 2;
  const blockAlign = numChannels * bytesPerSample;
  const byteRate = sampleRate * blockAlign;
  const dataSize = frameCount * blockAlign;
  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);

  writeString(view, 0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeString(view, 8, 'WAVE');
  writeString(view, 12, 'fmt ');
  view.setUint32(16, 16, true); // PCM chunk size
  view.setUint16(20, 1, true);  // Audio format: PCM
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, byteRate, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, 16, true); // Bits per sample
  writeString(view, 36, 'data');
  view.setUint32(40, dataSize, true);

  let offset = 44;
  for (let i = 0; i < frameCount; i += 1) {
    for (let ch = 0; ch < numChannels; ch += 1) {
      const sample = channels[ch][i] ?? 0;
      const clamped = Math.max(-1, Math.min(1, sample));
      view.setInt16(offset, clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff, true);
      offset += 2;
    }
  }

  return buffer;
}

function writeString(view: DataView, offset: number, str: string): void {
  for (let i = 0; i < str.length; i += 1) {
    view.setUint8(offset + i, str.charCodeAt(i));
  }
}

export function audioBufferToWavBlob(audioBuffer: AudioBuffer): Blob {
  const channels: Float32Array[] = [];
  for (let ch = 0; ch < audioBuffer.numberOfChannels; ch += 1) {
    channels.push(audioBuffer.getChannelData(ch));
  }
  const wavBytes = encodeWavFromChannels(channels, audioBuffer.sampleRate);
  return new Blob([wavBytes], { type: 'audio/wav' });
}

export function computeWaveformPeaks(data: Float32Array, barCount = 96): number[] {
  if (!data.length || barCount <= 0) return [];
  const blockSize = Math.max(1, Math.floor(data.length / barCount));
  const peaks: number[] = [];
  let maxPeak = 0.001;

  for (let i = 0; i < barCount; i += 1) {
    const start = i * blockSize;
    const end = Math.min(data.length, start + blockSize);
    let peak = 0;
    for (let j = start; j < end; j += 1) {
      const abs = Math.abs(data[j]);
      if (abs > peak) peak = abs;
    }
    peaks.push(peak);
    if (peak > maxPeak) maxPeak = peak;
  }

  return peaks.map((p) => Number((p / maxPeak).toFixed(3)));
}

/**
 * Computes deterministic waveform peaks for built-in sounds without instantiating
 * AudioContext before a user gesture (avoids browser autoplay warnings).
 */
export function getBuiltInPreviewPeaks(
  source: 'kick' | 'snare' | 'hihat' | 'synth',
  barCount = 64
): number[] {
  const peaks: number[] = [];
  for (let i = 0; i < barCount; i += 1) {
    const t = i / Math.max(1, barCount - 1);
    if (source === 'kick') {
      const env = Math.exp(-t * 3.8);
      peaks.push(Number(Math.max(0.06, env * (0.85 + 0.15 * Math.abs(Math.sin(i * 1.4)))).toFixed(3)));
    } else if (source === 'snare') {
      const env = Math.exp(-t * 4.2);
      const jitter = 0.6 + 0.4 * Math.abs(Math.sin(i * 2.7 + 0.5));
      peaks.push(Number(Math.max(0.05, env * jitter).toFixed(3)));
    } else if (source === 'hihat') {
      const env = Math.exp(-t * 5.6);
      const shimmer = 0.5 + 0.5 * Math.abs(Math.cos(i * 3.1));
      peaks.push(Number(Math.max(0.04, env * shimmer).toFixed(3)));
    } else {
      const attack = Math.min(1, t / 0.04);
      const env = attack * Math.exp(-t * 2.65);
      const pulse = 0.78 + 0.22 * Math.abs(Math.sin(i * 1.1));
      peaks.push(Number(Math.max(0.06, env * pulse).toFixed(3)));
    }
  }
  return peaks;
}

