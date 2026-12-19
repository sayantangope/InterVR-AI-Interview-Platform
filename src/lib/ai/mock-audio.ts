/**
 * About half a second of valid, silent MP3 (MPEG-1 Layer III, 128 kbps,
 * 44.1 kHz): a 4-byte frame header followed by zeros, repeated. Used as the
 * interviewer's "voice" when AI_MOCKS=true, so the browser's audio element
 * plays and ends normally without a text-to-speech provider.
 */
const FRAME_BYTES = 417; // 144 * 128000 / 44100, rounded down (no padding)
const HEADER = [0xff, 0xfb, 0x90, 0x00];

export function silentMp3(frames = 20): Uint8Array {
  const out = new Uint8Array(FRAME_BYTES * frames);
  for (let f = 0; f < frames; f++) out.set(HEADER, f * FRAME_BYTES);
  return out;
}
