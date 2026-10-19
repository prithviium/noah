/**
 * Cognify - NOAH student performance report (PDF)
 * A mission-report style document: grey paper, punch holes and a ruled margin
 * down the left, Departure Mono throughout, markdown-like headings, boxed
 * tables and a pixel-square score trend. Vector only; the font is embedded.
 */
(function () {
    const PAPER = '#C7C7C5';
    const INK = '#1A1A1A';
    const SOFT = '#474747';
    const FAINT = '#9A9A98';
    const HOLE = '#2A2A2A';
    const FONT = 'DepartureMono';
    // The dashboard's red / amber / green scale, deepened a step so it still
    // reads on grey paper (the bright Primer tones fall below 3:1 here).
    const GOOD = '#14602B', MID = '#7A5200', BAD = '#A6171F';

    const rgb = (hex) => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));

    // Accuracy -> red at 0, amber at 50, green at 100.
    function scoreHex(pct) {
        const [A, B, C] = [BAD, MID, GOOD].map(rgb);
        const p = Math.min(100, Math.max(0, pct));
        const [from, to, t] = p <= 50 ? [A, B, p / 50] : [B, C, (p - 50) / 50];
        return '#' + from.map((c, k) => Math.round(c + (to[k] - c) * t).toString(16).padStart(2, '0')).join('');
    }

    function build(JsPDF, { student, className, insight, topics, fontBase64 }) {
        const doc = new JsPDF({ unit: 'pt', format: 'a4', compress: true });
        doc.addFileToVFS('DepartureMono-Regular.ttf', fontBase64);
        doc.addFont('DepartureMono-Regular.ttf', FONT, 'normal');

        const PW = doc.internal.pageSize.getWidth();
        const PH = doc.internal.pageSize.getHeight();
        const LEFT = 72, RIGHT = PW - 34;
        const CW = RIGHT - LEFT;
        const TOP = 108, BOTTOM = PH - 52;
        const SIZE = 9, LEAD = 13;
        let y = TOP;

        const fill = (hex) => doc.setFillColor(...rgb(hex));
        const stroke = (hex, w = 0.8) => { doc.setDrawColor(...rgb(hex)); doc.setLineWidth(w); };
        const type = (size = SIZE, hex = INK) => { doc.setFont(FONT, 'normal'); doc.setFontSize(size); doc.setTextColor(...rgb(hex)); };

        // Paper, ruled margin and punch holes. Runs once per page, before its content.
        function paper() {
            fill(PAPER); doc.rect(0, 0, PW, PH, 'F');
            stroke(INK, 0.7); doc.line(44, 0, 44, PH);
            fill(HOLE);
            for (let hy = 40; hy < PH; hy += 66) doc.circle(22, hy, 7.2, 'F');
        }
        paper();

        const room = (h) => { if (y + h > BOTTOM) { doc.addPage(); paper(); y = TOP; return true; } return false; };
        const gap = (n = 1) => { y += LEAD * n; };
        const line = (str, { x = LEFT, hex = INK, size = SIZE, align } = {}) => {
            room(LEAD); type(size, hex);
            doc.text(String(str), x, y, align ? { align } : undefined);
            y += LEAD;
        };
        const wrap = (str, opts = {}) => {
            type(opts.size || SIZE, opts.hex || INK);
            doc.splitTextToSize(String(str), opts.width || CW).forEach(l => line(l, opts));
        };
        const heading = (str, level = 2) => { room(LEAD * 3); gap(); line(`${'#'.repeat(level)} ${str.toUpperCase()}`); gap(0.5); };

        const results = [...student.results];
        const dateOf = (r) => String(r.date || '').split(' ')[0];
        const stamp = new Date().toLocaleDateString('en-US', { month: 'short', day: '2-digit', year: 'numeric' }).toUpperCase();

        // ---------- Header block (counter is written at the end, once pages are known) ----------
        y = 68;
        line('# STUDENT PERFORMANCE REPORT');
        y = TOP - 4;
        wrap(`SUBJECT: PERFORMANCE SUMMARY FOR ${student.name.toUpperCase()}`);
        line(`STUDENT ID: ${String(student.id).toUpperCase()}`);
        line(`CLASS: ${className.toUpperCase()}`);
        line(`REPORT DATE: ${stamp}`);
        gap(0.5);
        line('---');

        if (results.length === 0) {
            heading('Overview');
            wrap('This student has not taken an exam yet, so there is no performance to report.');
        } else {
            const scores = results.map(r => Number(r.score) || 0);
            const avg = Math.round(scores.reduce((t, s) => t + s, 0) / scores.length);

            // ---------- Overview ----------
            heading('Overview');
            wrap(insight);

            // ---------- Marks: boxed table ----------
            heading('Marks', 3);
            const passed = scores.filter(s => s >= 60).length;
            const rows = [
                ['Exams taken', String(results.length), 'Papers sat so far', INK],
                ['Average score', `${avg}%`, 'Mean of all exam scores', scoreHex(avg)],
                ['Best score', `${Math.max(...scores)}%`, 'Highest single exam', scoreHex(Math.max(...scores))],
                ['Passed', `${passed} / ${results.length}`, 'Exams at 60% or above', scoreHex((passed / results.length) * 100)],
            ];
            const cols = [0, 150, 250], tw = CW - 8;
            const rowH = 17;
            const th = rowH * (rows.length + 1) + 12;
            room(th + LEAD);
            const tx = LEFT + 4;
            stroke(INK, 1);
            doc.rect(tx, y - 11, tw, th, 'S');
            stroke(INK, 0.7);
            [cols[1], cols[2]].forEach(c => doc.line(tx + c, y - 11, tx + c, y - 11 + th));
            doc.line(tx, y - 11 + rowH + 3, tx + tw, y - 11 + rowH + 3);
            type(SIZE, INK);
            ['Metric', 'Result', 'Notes'].forEach((h, i) => doc.text(h, tx + cols[i] + 9, y + 1));
            let ry = y + 1 + rowH + 6;
            rows.forEach(([a, b, c, hex]) => {
                type(SIZE, INK);
                doc.text(a, tx + cols[0] + 9, ry);
                doc.text(c, tx + cols[2] + 9, ry);
                type(SIZE, hex);
                doc.text(b, tx + cols[2] - 9, ry, { align: 'right' });
                ry += rowH;
            });
            y += th + 6;

            // ---------- Score trend ----------
            heading('Score trend', 3);
            const pts = [...results].reverse().slice(-10);
            const chartH = 150;
            room(chartH + LEAD);
            const x0 = LEFT + 34, x1 = RIGHT - 22;
            const y0 = y + 4, y1 = y + chartH - 26;
            const X = (i) => (pts.length === 1 ? (x0 + x1) / 2 : x0 + (i * (x1 - x0)) / (pts.length - 1));
            const Y = (v) => y1 - (v / 100) * (y1 - y0);
            [0, 25, 50, 75, 100].forEach(v => {
                stroke(v === 0 ? INK : FAINT, v === 0 ? 0.9 : 0.4);
                doc.line(x0 - 8, Y(v), x1 + 14, Y(v));
                type(7, SOFT); doc.text(String(v), x0 - 14, Y(v) + 2.5, { align: 'right' });
            });
            stroke(GOOD, 0.9); doc.setLineDashPattern([2.5, 2.5], 0);
            doc.line(x0 - 8, Y(60), x1 + 14, Y(60));
            doc.setLineDashPattern([], 0);
            type(7, GOOD); doc.text('PASS 60', x1 + 14, Y(60) - 4, { align: 'right' });
            if (pts.length > 1) {
                stroke(INK, 1.2);
                pts.slice(1).forEach((r, i) => doc.line(X(i), Y(Number(pts[i].score) || 0), X(i + 1), Y(Number(r.score) || 0)));
            }
            pts.forEach((r, i) => {
                const s = Number(r.score) || 0;
                fill(scoreHex(s)); doc.rect(X(i) - 3.5, Y(s) - 3.5, 7, 7, 'F');
                type(7.5, scoreHex(s)); doc.text(`${s}%`, X(i), Y(s) - 8, { align: 'center' });
                type(6.5, SOFT); doc.text(dateOf(r), X(i), y1 + 12, { align: 'center' });
            });
            y += chartH;

            // ---------- Topics ----------
            heading('Topics to revisit', 3);
            if (topics.length) topics.slice(0, 12).forEach(([t, n]) => line(`- ${t.toUpperCase()} (${n})`, { hex: BAD }));
            else wrap('No weak topics have been flagged.');
        }

        gap();
        line('---');
        line('END OF REPORT');

        // ---------- Running counter, top right ----------
        const pages = doc.getNumberOfPages();
        for (let p = 1; p <= pages; p++) {
            doc.setPage(p);
            type(SIZE, INK);
            doc.text(`${p}/${pages}`, RIGHT, 68, { align: 'right' });
            type(7, SOFT);
            doc.text('COGNIFY NOAH', LEFT, PH - 30);
        }

        doc.setProperties({
            title: `Performance report - ${student.name}`,
            subject: `${student.id}, ${className}`,
            author: 'Cognify NOAH',
            creator: 'Cognify NOAH',
        });
        return doc;
    }

    window.reportPdf = { build };
}());
