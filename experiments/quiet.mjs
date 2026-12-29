// A silent stand-in for the microphone. Without it, a test browser listens to the real room and sends what it hears to the call.
import { mkdirSync, writeFileSync } from 'node:fs';
const dir = `${process.cwd()}/experiments/out`, file = `${dir}/silence.wav`, n = 48000 * 2 * 10, h = Buffer.alloc(44);
h.write('RIFF', 0); h.writeUInt32LE(36 + n, 4); h.write('WAVEfmt ', 8); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22); h.writeUInt32LE(48000, 24); h.writeUInt32LE(96000, 28); h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34); h.write('data', 36); h.writeUInt32LE(n, 40);
mkdirSync(dir, { recursive: true }); writeFileSync(file, Buffer.concat([h, Buffer.alloc(n)]));
export const quietMic = ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', `--use-file-for-fake-audio-capture=${file}`];
