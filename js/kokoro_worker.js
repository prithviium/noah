// Kokoro text-to-speech, run off the main thread so the exam UI never stalls.
// The model (~90 MB) downloads from Hugging Face once and is cached by the browser.
// Without cross-origin isolation it runs single-threaded, at roughly 2 s of work
// per 1 s of speech, so the page asks for audio ahead of time (see voice_engine.js).
// Protocol in:  {type: 'load'} | {type: 'speak', id, text} | {type: 'cancel'}
// Protocol out: {type: 'ready'} | {type: 'error', id?, message}
//               {type: 'audio', id, audio: Float32Array, rate}
import { KokoroTTS } from './vendor/kokoro-js/kokoro.web.js';

const VOICE = 'am_michael';
let loading = null; // resolves to the model; speak requests can arrive before it is ready
let queue = []; // one generation at a time: the model can't run two at once

const sentences = (text) => (text.match(/[^.!?]+[.!?]*/g) || [text]).map(s => s.trim()).filter(Boolean);

async function drain() {
    while (queue.length) {
        const { id, text } = queue[0];
        try {
            // Sentence by sentence keeps each run short; the pieces are joined into one clip.
            const parts = [];
            const tts = await loading;
            for (const s of sentences(text)) parts.push(await tts.generate(s, { voice: VOICE }));
            const audio = new Float32Array(parts.reduce((n, p) => n + p.audio.length, 0));
            let at = 0;
            for (const p of parts) { audio.set(p.audio, at); at += p.audio.length; }
            self.postMessage({ type: 'audio', id, audio, rate: parts[0].sampling_rate }, [audio.buffer]);
        } catch (err) {
            self.postMessage({ type: 'error', id, message: String(err && err.message || err) });
        }
        queue.shift();
    }
}

self.onmessage = async ({ data }) => {
    if (data.type === 'load') {
        try {
            loading = loading || KokoroTTS.from_pretrained('onnx-community/Kokoro-82M-v1.0-ONNX', { dtype: 'q8', device: 'wasm' });
            await loading;
            self.postMessage({ type: 'ready' });
        } catch (err) {
            self.postMessage({ type: 'error', message: String(err && err.message || err) });
        }
    } else if (data.type === 'speak') {
        queue.push(data);
        if (queue.length === 1) drain();
    } else if (data.type === 'cancel') {
        queue = queue.slice(0, 1); // the one in progress finishes; the rest are dropped
    }
};
