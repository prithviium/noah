/**
 * Cognify - NOAH Voice Engine
 * Manages SpeechSynthesis (NOAH's spoken voice) and continuous SpeechRecognition
 * (STT) that stays open across pauses for a whole answer window.
 */

class VoiceEngine {
    constructor() {
        this.synth = window.speechSynthesis;
        this.recognition = null;
        this.isListening = false;
        this._cap = null;
        this.isSpeaking = false;
        this.audioContext = null;
        this.selectedVoice = null;

        // The voice's own pitch and pace: pulling either away from 1 is what makes
        // a synthetic voice sound robotic (0.65 / 0.92 here made every voice drone).
        this.pitch = 1;
        this.rate = 1;

        this.initVoices();
        this.initRecognition();
        if (VoiceEngine.kokoroWanted()) this.loadKokoro();
    }

    // --- Kokoro (the default voice) ----------------------------------------
    // A natural neural voice generated in the browser, free and on every device
    // by default. ?voice=browser switches a device to the browser's own voice
    // (remembered; ?voice=kokoro switches back). A device in data-saver mode
    // never downloads the ~90 MB model. Until the model is loaded, or if a line
    // is slow to generate, NOAH uses the browser voice so nothing is held up.
    static kokoroWanted() {
        try {
            const asked = new URLSearchParams(location.search).get('voice');
            if (asked) localStorage.setItem('noahVoice', asked);
            if (localStorage.getItem('noahVoice') === 'browser') return false;
            return !(navigator.connection && navigator.connection.saveData);
        } catch (e) {
            return true;
        }
    }

    loadKokoro() {
        try {
            this._kokoro = new Worker('js/kokoro_worker.js', { type: 'module' });
        } catch (e) {
            return;
        }
        this._clips = new Map(); // text -> {id, audio, rate, waiters}
        this._clipSeq = 0;
        this._cur = null;
        const t0 = performance.now();
        this._kokoro.onmessage = ({ data }) => {
            if (data.type === 'ready') {
                console.info(`Kokoro voice ready in ${Math.round(performance.now() - t0)} ms`);
                return;
            }
            const clip = [...this._clips.values()].find(c => c.id === data.id);
            if (data.type === 'error') console.warn('Kokoro voice:', data.message);
            if (!clip) return;
            if (data.type === 'audio') Object.assign(clip, { audio: data.audio, rate: data.rate });
            else this._clips.delete(clip.text); // failed: that line uses the browser voice
            clip.waiters.splice(0).forEach(fn => fn());
        };
        this._kokoro.postMessage({ type: 'load' });
        // Browsers only allow audio to start after a user gesture: unlock it on the first one.
        const unlock = () => this._audio();
        document.addEventListener('pointerdown', unlock, { capture: true });
        document.addEventListener('keydown', unlock, { capture: true });
    }

    // Generating is slower than speaking, so lines are made ahead of time: the
    // exam passes every question as soon as the sitting starts. Lines never
    // prepared (feedback, notices) use the browser voice.
    prepare(texts) {
        if (!this._kokoro) return;
        for (const text of texts) {
            // Kokoro's voices here are English: Hindi lines use the browser's Hindi voice.
            if (!text || this._clips.has(text) || VoiceEngine.isHindi(text)) continue;
            const clip = { id: ++this._clipSeq, text, audio: null, rate: 0, waiters: [] };
            this._clips.set(text, clip);
            this._kokoro.postMessage({ type: 'speak', id: clip.id, text });
        }
    }

    forgetPrepared() {
        if (!this._kokoro) return;
        this._clips.clear();
        this._kokoro.postMessage({ type: 'cancel' });
    }

    _audio() {
        this._audioCtx = this._audioCtx || new AudioContext();
        if (this._audioCtx.state === 'suspended') this._audioCtx.resume();
        return this._audioCtx;
    }

    // Plays a prepared line. A line still being made is waited for (up to 8 s,
    // which covers the first question of a sitting) before falling back.
    _kokoroSpeak(clip, onEnd, onStart) {
        const cur = { onEnd, source: null };
        this._cur = cur;
        const play = () => {
            if (this._cur !== cur) return; // stopped while waiting
            clearTimeout(cur.timer);
            if (!clip.audio) {
                this._cur = null;
                this._browserSpeak(clip.text, onEnd, onStart);
                return;
            }
            const ctx = this._audio();
            const buffer = ctx.createBuffer(1, clip.audio.length, clip.rate);
            buffer.copyToChannel(clip.audio, 0);
            cur.source = ctx.createBufferSource();
            cur.source.buffer = buffer;
            cur.source.connect(ctx.destination);
            cur.source.onended = () => {
                if (this._cur !== cur) return;
                this._cur = null;
                this.isSpeaking = false;
                if (window.audioVisualizer) window.audioVisualizer.setMode('idle');
                if (onEnd) onEnd();
            };
            cur.source.start();
            this.isSpeaking = true;
            if (window.audioVisualizer) window.audioVisualizer.setMode('speaking');
            if (onStart) onStart();
        };
        if (clip.audio) return play();
        clip.waiters.push(play);
        cur.timer = setTimeout(() => { clip.waiters = clip.waiters.filter(fn => fn !== play); play(); }, 8000);
    }

    initVoices() {
        if (!this.synth) return;
        const loadVoices = () => {
            this.selectedVoice = VoiceEngine.bestVoice(this.synth.getVoices(), 'en');
        };

        loadVoices();
        if (this.synth.onvoiceschanged !== undefined) {
            this.synth.onvoiceschanged = loadVoices;
        }
    }

    initRecognition() {
        const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
        if (!SpeechRecognition) {
            console.warn('SpeechRecognition API not supported in this browser. Fallback input available.');
            return;
        }

        this.recognition = new SpeechRecognition();
        this.recognition.continuous = true;
        this.recognition.interimResults = true;
        this.recognition.lang = 'en-US';
    }

    // The exam's language: what the mic listens for. 'hi-IN' for Hindi papers,
    // 'en-US' otherwise (and again once the exam closes).
    setLanguage(locale) {
        if (this.recognition) this.recognition.lang = locale;
    }

    static isHindi(text) {
        return /[\u0900-\u097F]/.test(text || '');
    }

    // A voice that can read Hindi, looked up when needed: voices load late.
    _hindiVoice() {
        return VoiceEngine.bestVoice(this.synth ? this.synth.getVoices() : [], 'hi');
    }

    // The most natural-sounding voice for a language. Browsers list dozens, and
    // the first is often a novelty voice (macOS: Albert, Zarvox, Bad News…).
    // Edge's "Natural" voices and Chrome's Google voices are neural and sound
    // closest to a person; Apple's Premium/Enhanced ones come next.
    static bestVoice(voices, lang) {
        const novelty = /^(albert|bad news|bahh|bells|boing|bubbles|cellos|good news|jester|organ|superstar|trinoids|whisper|wobble|zarvox|fred|junior|ralph|kathy|eddy|flo|grandma|grandpa|reed|rocko|sandy|shelley)\b/i;
        const score = (v) => {
            let s = 0;
            if (/natural|neural|online/i.test(v.name)) s += 100;
            if (/google/i.test(v.name)) s += 60;
            if (/premium|enhanced|siri/i.test(v.name)) s += 50;
            if (!v.localService) s += 10;
            if (/^en[-_](in|us|gb)/i.test(v.lang)) s += 5; // the class's own accents first
            if (/^en[-_]in/i.test(v.lang)) s += 3;
            if (novelty.test(v.name)) s -= 1000;
            return s;
        };
        const ofLang = voices.filter(v => v.lang.replace('_', '-').toLowerCase().startsWith(lang));
        return ofLang.sort((a, b) => score(b) - score(a))[0] || (lang === 'en' ? voices[0] || null : null);
    }

    speak(text, onEndCallback, onStartCallback) {
        this.stopSpeaking();
        const clip = this._clips && this._clips.get(text);
        if (clip && this._audioCtx) {
            this._kokoroSpeak(clip, onEndCallback, onStartCallback);
            return;
        }
        this._browserSpeak(text, onEndCallback, onStartCallback);
    }

    _browserSpeak(text, onEndCallback, onStartCallback) {
        if (!this.synth) {
            if (onEndCallback) onEndCallback();
            return;
        }

        this.stopSpeaking();

        const utterance = new SpeechSynthesisUtterance(text);
        if (VoiceEngine.isHindi(text)) {
            const hindi = this._hindiVoice();
            if (!hindi) {
                // An English voice can't read Devanagari, and some browsers never
                // fire onend for it, which would stall the exam: skip it instead.
                if (this.onMissingVoice) this.onMissingVoice();
                if (onEndCallback) setTimeout(onEndCallback, 0);
                return;
            }
            utterance.voice = hindi;
            utterance.lang = hindi.lang;
        } else if (this.selectedVoice) {
            utterance.voice = this.selectedVoice;
        }
        utterance.pitch = this.pitch;
        utterance.rate = this.rate;

        utterance.onstart = () => {
            this.isSpeaking = true;
            if (window.audioVisualizer) window.audioVisualizer.setMode('speaking');
            if (onStartCallback) onStartCallback();
        };

        utterance.onend = () => {
            this.isSpeaking = false;
            if (window.audioVisualizer) window.audioVisualizer.setMode('idle');
            if (onEndCallback) onEndCallback();
        };

        utterance.onerror = (err) => {
            console.error('Speech synthesis error:', err);
            this.isSpeaking = false;
            if (window.audioVisualizer) window.audioVisualizer.setMode('idle');
            if (onEndCallback) onEndCallback();
        };

        this.synth.speak(utterance);
    }

    stopSpeaking() {
        if (this._cur) {
            const cur = this._cur;
            this._cur = null;
            clearTimeout(cur.timer);
            if (cur.source) cur.source.stop();
            this.isSpeaking = false;
            if (window.audioVisualizer) window.audioVisualizer.setMode('idle');
            // The browser voice reports a cancelled utterance as ended (asynchronously); match it.
            if (cur.onEnd) setTimeout(cur.onEnd, 0);
        }
        if (this.synth && this.synth.speaking) {
            this.synth.cancel();
            this.isSpeaking = false;
            if (window.audioVisualizer) window.audioVisualizer.setMode('idle');
        }
    }

    // --- Answer capture ---------------------------------------------------
    // Keeps the mic open for as long as the caller wants (the exam gives each
    // question a fixed window). Browsers end a recognition session on their
    // own after silence or a time cap, so a session that ends while capture
    // is still wanted is simply restarted and its text carried forward.
    //
    //   onInterim(fullTextSoFar)  — every time the running transcript changes
    //   onProblem(kind, message)  — 'blocked' | 'no-mic' (fatal) | 'unstable'
    //                               | 'network' (recoverable)
    // Returns false when this browser has no speech recognition at all.
    startCapture({ onInterim, onProblem } = {}) {
        if (!this.recognition) return false;
        this.stopSpeaking();
        this.cancelCapture();

        this._cap = {
            active: true,
            stopping: false,
            committed: '',
            sessionText: '',
            confidences: [],
            sessionConfidences: [],
            problems: 0,
            fastRestarts: 0,
            lastStart: 0,
            onInterim,
            onProblem,
            waiters: []
        };
        this._openSession();
        return true;
    }

    _join(a, b) {
        return [a, b].map(t => (t || '').trim()).filter(Boolean).join(' ');
    }

    _captureText() {
        return this._cap ? this._join(this._cap.committed, this._cap.sessionText) : '';
    }

    _openSession() {
        const cap = this._cap;
        const rec = this.recognition;
        if (!cap || !cap.active) return;

        rec.onstart = () => {
            this.isListening = true;
            if (window.audioVisualizer) window.audioVisualizer.setMode('listening');
        };

        rec.onresult = (event) => {
            if (this._cap !== cap) return;
            // With continuous=true, event.results holds every result of this
            // session (finals plus the trailing interim).
            cap.sessionText = Array.from(event.results).map(r => r[0].transcript).join(' ');
            // Only finalised segments carry a real confidence (interim ones report 0).
            cap.sessionConfidences = Array.from(event.results).filter(r => r.isFinal && r[0].confidence > 0).map(r => r[0].confidence);
            if (cap.onInterim) cap.onInterim(this._captureText());
        };

        rec.onerror = (event) => {
            if (this._cap !== cap) return;
            const err = event.error;
            if (err === 'no-speech' || err === 'aborted') return;
            if (err === 'not-allowed' || err === 'service-not-allowed') {
                cap.active = false;
                if (cap.onProblem) cap.onProblem('blocked', 'Microphone access is blocked. Allow it in your browser, or type your answer below.');
            } else if (err === 'audio-capture') {
                cap.active = false;
                if (cap.onProblem) cap.onProblem('no-mic', 'No microphone was found. Type your answer below.');
            } else {
                cap.problems++;
                if (cap.onProblem) cap.onProblem('network', 'The speech service dropped out; retrying.');
            }
        };

        rec.onend = () => {
            this.isListening = false;
            if (window.audioVisualizer) window.audioVisualizer.setMode('idle');
            if (this._cap !== cap) return;

            // Carry this session's text forward whether we restart or stop.
            cap.committed = this._join(cap.committed, cap.sessionText);
            cap.sessionText = '';
            cap.confidences.push(...cap.sessionConfidences);
            cap.sessionConfidences = [];

            if (cap.active && !cap.stopping) {
                const now = Date.now();
                cap.fastRestarts = now - cap.lastStart < 700 ? cap.fastRestarts + 1 : 0;
                if (cap.fastRestarts > 8) {
                    cap.active = false;
                    if (cap.onProblem) cap.onProblem('unstable', 'The microphone keeps cutting out. Type your answer below.');
                    return;
                }
                setTimeout(() => this._startRecognition(cap), 120);
                return;
            }

            const text = this._captureText();
            cap.waiters.splice(0).forEach(resolve => resolve(text));
        };

        this._startRecognition(cap);
    }

    _startRecognition(cap) {
        if (this._cap !== cap || !cap.active) return;
        cap.lastStart = Date.now();
        try {
            this.recognition.start();
        } catch (e) {
            // InvalidStateError: either a session is already running (fine),
            // or a previous one is still winding down after abort() — in
            // which case try again shortly.
            if (!this.isListening) setTimeout(() => this._startRecognition(cap), 250);
        }
    }

    // How sure the speech recogniser was of the last capture (0-1), or null when
    // it reported nothing, e.g. nothing was said or the browser gives no scores.
    captureConfidence() {
        const all = this._cap ? [...this._cap.confidences, ...this._cap.sessionConfidences] : [];
        return all.length ? all.reduce((a, b) => a + b, 0) / all.length : null;
    }

    // Ends the capture and resolves with everything heard, including text the
    // browser was still finalizing when the window closed.
    finishCapture() {
        const cap = this._cap;
        if (!cap) return Promise.resolve('');
        cap.active = false;
        cap.stopping = true;

        return new Promise((resolve) => {
            const done = () => resolve(this._captureText());
            if (!this.isListening) {
                done();
                return;
            }
            cap.waiters.push(resolve);
            try { this.recognition.stop(); } catch (e) { done(); return; }
            // Safety net so a browser that never fires onend can't hang the exam.
            setTimeout(() => { if (cap.waiters.length) { cap.waiters.splice(0).forEach(r => r(this._captureText())); } }, 1500);
        });
    }

    // Drops the capture without reporting anything (exam closed, tab left).
    cancelCapture() {
        const cap = this._cap;
        if (cap) {
            cap.active = false;
            cap.stopping = true;
            cap.waiters.splice(0).forEach(resolve => resolve(''));
        }
        this._cap = null;
        if (this.recognition) {
            try { this.recognition.abort(); } catch (e) { /* not running */ }
        }
        this.isListening = false;
        if (window.audioVisualizer) window.audioVisualizer.setMode('idle');
    }

    // Kept as the single "make sure the mic is off" call used on exam exit.
    stopListening() {
        this.cancelCapture();
    }
}

window.voiceEngine = new VoiceEngine();
