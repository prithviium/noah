/**
 * The landing page's exam card, played on a loop over two questions:
 * NOAH types the question, the student "speaks" (an uneven waveform while the
 * transcript arrives word by word), then the grade fills in. The markup holds
 * question 3 finished, which is what shows with reduced motion or without JS.
 */
(() => {
    const QUESTIONS = [
        {
            num: '3', time: 102, grade: 9, label: 'Correct', partial: false,
            question: 'Why does the sky look blue during the day?',
            answer: 'Light reaches the air and bumps into tiny gas molecules. Blue light has a short wavelength, so it gets scattered much more than red, and that scattered blue reaches our eyes from every part of the sky.',
        },
        {
            num: '4', time: 65, grade: 6, label: 'Partly correct', partial: true,
            question: 'What does a plant need to make its own food?',
            answer: 'It needs sunlight and water. The leaves take in the sunlight and use the water to make sugar, and I think they give out oxygen too.',
        },
    ];

    const card = document.getElementById('examCard');
    if (!card || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const $ = (name) => card.querySelector(`[data-card="${name}"]`);
    const el = {
        num: $('num'), timer: $('timer'), ask: $('ask'), question: $('question'),
        box: $('answer-box'), answer: $('answer'), grade: $('grade'), bar: $('bar'),
        pill: $('pill'), score: $('score'), bars: [...$('wave').children],
    };
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    const rand = (a, b) => a + Math.random() * (b - a);
    const clock = (s) => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;

    // --- Waveform: each bar follows a loudness envelope (bursts per word, dips
    // between them) times its own jitter, so the shape is never even or repeating.
    let loud = 0, target = 0, speaking = false, raf = 0;
    const n = el.bars.length;
    const heights = el.bars.map(() => 0.12);
    const wants = el.bars.map(() => 0.12);
    const due = el.bars.map(() => 0);   // when each bar next picks a new height
    const frame = (now) => {
        loud += (target - loud) * 0.3;
        for (let i = 0; i < n; i++) {
            if (now >= due[i]) {
                // each bar on its own clock, so neighbours never move together
                due[i] = now + rand(70, 160);
                const shape = 0.6 + 0.4 * Math.sin(Math.PI * (i + 0.5) / n); // a little fuller mid-strip
                const spike = Math.random() < 0.12 ? rand(1.2, 1.5) : 1;      // the odd loud consonant
                wants[i] = speaking ? Math.min(1, 0.1 + loud * shape * spike * Math.random() ** 0.8) : 0.12;
            }
            heights[i] += (wants[i] - heights[i]) * (wants[i] > heights[i] ? 0.5 : 0.18); // quick attack, slower fall
            el.bars[i].style.transform = `scaleY(${heights[i].toFixed(3)})`;
        }
        raf = speaking || heights.some((h) => h > 0.13) ? requestAnimationFrame(frame) : 0;
    };
    const wave = (on) => { speaking = on; due.fill(0); if (!raf) raf = requestAnimationFrame(frame); };

    let tick = 0;
    const countdown = (from) => {
        clearInterval(tick);
        let s = from;
        el.timer.textContent = clock(s);
        tick = setInterval(() => { s = Math.max(0, s - 1); el.timer.textContent = clock(s); }, 1000);
    };

    async function typeQuestion(text) {
        el.question.textContent = '';
        el.question.classList.add('typing');
        for (const ch of text) {
            el.question.textContent += ch;
            await sleep(ch === ' ' ? rand(40, 70) : rand(22, 45));
        }
        el.question.classList.remove('typing');
    }

    async function speakAnswer(text) {
        el.answer.textContent = '';
        el.answer.classList.add('typing');
        wave(true);
        for (const word of text.split(' ')) {
            target = rand(0.55, 1);                       // the word's own loudness
            el.answer.textContent += (el.answer.textContent ? ' ' : '') + word;
            await sleep(110 + word.length * rand(28, 42)); // longer words take longer to say
            if (/[.,]$/.test(word)) { target = 0.08; await sleep(rand(260, 420)); } // breath at a comma or full stop
            else if (Math.random() < 0.18) { target = 0.15; await sleep(rand(80, 160)); } // small hesitation
        }
        wave(false);
        el.answer.classList.remove('typing');
    }

    async function play(q) {
        el.num.textContent = q.num;
        countdown(q.time);
        el.answer.textContent = '';
        el.grade.classList.add('is-off');
        el.bar.style.width = '0%';
        el.box.classList.add('is-dim');
        await typeQuestion(q.question);
        await sleep(500);
        el.box.classList.remove('is-dim');
        await sleep(300);
        await speakAnswer(q.answer);
        await sleep(700);
        // graded
        clearInterval(tick);
        el.pill.textContent = q.label;
        el.pill.className = `pill ${q.partial ? 'pill-partial' : 'pill-ok'}`;
        el.bar.classList.toggle('is-partial', q.partial);
        el.score.textContent = String(q.grade);
        el.grade.classList.remove('is-off');
        await sleep(150);
        el.bar.style.width = `${q.grade * 10}%`;
        await sleep(3200);
        // clear for the next question
        el.ask.classList.add('is-off');
        el.box.classList.add('is-off');
        el.grade.classList.add('is-off');
        await sleep(400);
        el.ask.classList.remove('is-off');
        el.box.classList.remove('is-off');
    }

    (async () => {
        await sleep(600); // let the hero settle first
        for (let i = 0; ; i = (i + 1) % QUESTIONS.length) await play(QUESTIONS[i]);
    })();
})();
