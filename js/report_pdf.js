/**
 * Cognify - NOAH student performance report (PDF)
 * Builds an A4 document with jsPDF: a masthead, the figures that matter, a
 * hand-drawn score trend, the answer split, weak topics, exam history and
 * retake status. Vector only; no images, no fonts to download.
 */
(function () {
    const INK = '#1F2328';
    const SOFT = '#656D76';
    const HAIR = '#D0D7DE';
    const GOOD = '#1A7F37';
    const MID = '#9A6700';
    const BAD = '#D1242F';
    const WASH = { good: '#DAFBE1', mid: '#FFF8C5', bad: '#FFEBE9', none: '#F1F0EC' };

    const rgb = (hex) => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));

    // Accuracy -> red / amber / green, the same scale the on-screen dashboard uses.
    function scoreRgb(pct) {
        const A = [209, 36, 47], B = [154, 103, 0], C = [26, 127, 55];
        const p = Math.min(100, Math.max(0, pct));
        const [from, to, t] = p <= 50 ? [A, B, p / 50] : [B, C, (p - 50) / 50];
        return from.map((c, k) => Math.round(c + (to[k] - c) * t));
    }
    const washFor = (pct) => (pct >= 70 ? WASH.good : pct >= 50 ? WASH.mid : WASH.bad);

    function build(JsPDF, { student, className, attempts, insight, topics }) {
        const doc = new JsPDF({ unit: 'pt', format: 'a4', compress: true });
        const PW = doc.internal.pageSize.getWidth();
        const PH = doc.internal.pageSize.getHeight();
        const M = 52;
        const CW = PW - 2 * M;
        const FOOT = 44;
        let y = M;

        const fill = (hex) => doc.setFillColor(...rgb(hex));
        const stroke = (hex, w = 0.6) => { doc.setDrawColor(...rgb(hex)); doc.setLineWidth(w); };
        const color = (c) => (Array.isArray(c) ? doc.setTextColor(...c) : doc.setTextColor(...rgb(c)));
        const font = (face, style, size, c) => { doc.setFont(face, style); doc.setFontSize(size); color(c); };
        const room = (h) => { if (y + h > PH - FOOT - 12) { doc.addPage(); y = M; return true; } return false; };

        const rule = (yy = y, hex = HAIR, w = 0.6) => { stroke(hex, w); doc.line(M, yy, PW - M, yy); };
        const para = (str, { size = 10, face = 'helvetica', style = 'normal', c = INK, lead = 1.55, width = CW, gap = 0 } = {}) => {
            font(face, style, size, c);
            doc.splitTextToSize(String(str), width).forEach(line => {
                room(size * lead);
                doc.text(line, M, y + size);
                y += size * lead;
            });
            y += gap;
        };
        const section = (title) => {
            room(60);
            y += 22;
            font('times', 'normal', 17, INK);
            doc.text(title, M, y);
            y += 9;
            rule(y);
            y += 16;
        };

        const results = [...student.results];
        const dateOf = (r) => String(r.date || '').split(' ')[0];
        const today = new Date().toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' });

        // ---------- Masthead ----------
        font('helvetica', 'bold', 9, INK);
        doc.text('COGNIFY', M, y + 9, { charSpace: 2.4 });
        const wordW = doc.getTextWidth('COGNIFY') + 7 * 2.4;
        fill('#1F2328');
        doc.roundedRect(M + wordW + 10, y + 0.5, 46, 13, 6.5, 6.5, 'F');
        font('helvetica', 'bold', 7, '#FFFFFF');
        doc.text('NOAH AI', M + wordW + 10 + 23, y + 9.2, { align: 'center', charSpace: 0.6 });
        font('helvetica', 'normal', 9, SOFT);
        doc.text('Student performance report', PW - M, y + 9, { align: 'right' });
        y += 26;
        rule(y, INK, 1.2);
        y += 44;

        font('times', 'normal', 36, INK);
        doc.splitTextToSize(student.name, CW).forEach(line => { doc.text(line, M, y); y += 38; });
        y -= 4;
        font('helvetica', 'normal', 11, SOFT);
        doc.text(`${student.id}   |   ${className}   |   Report date ${today}`, M, y + 11);
        y += 34;

        if (results.length === 0) {
            para('This student has not taken an exam yet, so there is no performance to report.', { size: 12, gap: 6 });
        } else {
            const scores = results.map(r => Number(r.score) || 0);
            const avg = Math.round(scores.reduce((t, s) => t + s, 0) / scores.length);
            const best = Math.max(...scores);
            const passed = scores.filter(s => s >= 60).length;
            const sum = (k) => results.reduce((t, r) => t + (Number(r[k]) || 0), 0);
            const correct = sum('correctCount'), partial = sum('partialCount'), wrong = sum('wrongCount');

            // ---------- Key figures ----------
            const figs = [
                ['Exams taken', String(results.length), INK],
                ['Average score', `${avg}%`, scoreRgb(avg)],
                ['Best score', `${best}%`, scoreRgb(best)],
                ['Passed', `${passed} of ${results.length}`, INK],
            ];
            const colW = CW / figs.length;
            figs.forEach(([label, value, c], i) => {
                const x = M + i * colW;
                if (i) { stroke(HAIR); doc.line(x - 14, y, x - 14, y + 58); }
                font('helvetica', 'normal', 8.5, SOFT);
                doc.text(label, x, y + 8);
                font('times', 'normal', 30, c);
                doc.text(value, x, y + 44);
            });
            y += 66;
            rule(y + 4);
            y += 10;

            // ---------- Prognosis ----------
            section('Prognosis');
            para(insight, { size: 13, face: 'times', lead: 1.5, gap: 2 });

            // ---------- Score trend ----------
            section('Score trend');
            const pts = [...results].reverse().slice(-10);
            const chartH = 150;
            room(chartH + 40);
            const px0 = M + 30, px1 = PW - M - 34;
            const py0 = y + 8, py1 = y + chartH - 22;
            const X = (i) => (pts.length === 1 ? (px0 + px1) / 2 : px0 + (i * (px1 - px0)) / (pts.length - 1));
            const Y = (v) => py1 - (v / 100) * (py1 - py0);
            [0, 25, 50, 75, 100].forEach(v => {
                stroke(v === 0 ? '#9AA2AA' : '#E6EAEE', v === 0 ? 0.9 : 0.5);
                doc.line(px0 - 6, Y(v), px1 + 8, Y(v));
                font('helvetica', 'normal', 7.5, SOFT);
                doc.text(String(v), px0 - 12, Y(v) + 2.6, { align: 'right' });
            });
            stroke(GOOD, 0.9);
            doc.setLineDashPattern([3, 3], 0);
            doc.line(px0 - 6, Y(60), px1 + 8, Y(60));
            doc.setLineDashPattern([], 0);
            font('helvetica', 'normal', 7.5, GOOD);
            doc.text('Pass 60%', px1 + 8, Y(60) - 4, { align: 'right' });
            if (pts.length > 1) {
                stroke(INK, 1.4);
                pts.slice(1).forEach((r, i) => doc.line(X(i), Y(Number(pts[i].score) || 0), X(i + 1), Y(Number(r.score) || 0)));
            }
            pts.forEach((r, i) => {
                const s = Number(r.score) || 0;
                fill('#FFFFFF'); stroke(rgbToHex(scoreRgb(s)), 2);
                doc.circle(X(i), Y(s), 4, 'FD');
                font('helvetica', 'bold', 8, scoreRgb(s));
                doc.text(`${s}%`, X(i), Y(s) - 9, { align: 'center' });
                font('helvetica', 'normal', 7, SOFT);
                doc.text(dateOf(r), X(i), py1 + 14, { align: 'center' });
            });
            y += chartH + 14;

            // ---------- Answers overall ----------
            section('Answers overall');
            const total = Math.max(correct + partial + wrong, 1);
            const seg = [[correct, GOOD, 'Correct'], [partial, MID, 'Partial'], [wrong, BAD, 'Wrong']];
            const barH = 10;
            fill('#E6EAEE'); doc.roundedRect(M, y, CW, barH, 5, 5, 'F');
            doc.saveGraphicsState();
            doc.roundedRect(M, y, CW, barH, 5, 5, null);
            doc.clip();
            doc.discardPath();
            let bx = M;
            seg.forEach(([n, hex]) => {
                const w = (n / total) * CW;
                if (w <= 0) return;
                fill(hex); doc.rect(bx, y, w, barH, 'F');
                bx += w;
            });
            doc.restoreGraphicsState();
            y += barH + 20;
            seg.forEach(([n, hex, label], i) => {
                const x = M + i * (CW / 3);
                fill(hex); doc.circle(x + 4, y - 3, 3.5, 'F');
                font('helvetica', 'normal', 10, INK);
                doc.text(`${label}`, x + 14, y);
                font('helvetica', 'bold', 10, INK);
                doc.text(`${n}  (${Math.round((n / total) * 100)}%)`, x + 14 + doc.getTextWidth(label) + 8, y);
            });
            y += 12;

            // ---------- Topics to revisit ----------
            section('Topics to revisit');
            if (topics.length) {
                let x = M;
                topics.slice(0, 12).forEach(([t, n]) => {
                    const label = `${t}  x${n}`;
                    font('helvetica', 'normal', 9, BAD);
                    const w = doc.getTextWidth(label) + 20;
                    if (x + w > PW - M) { x = M; y += 26; room(26); }
                    fill(WASH.bad); doc.roundedRect(x, y, w, 19, 9.5, 9.5, 'F');
                    doc.text(label, x + 10, y + 12.7);
                    x += w + 8;
                });
                y += 28;
            } else {
                para('No weak topics have been flagged.', { size: 10, c: SOFT });
            }

            // ---------- Exam history ----------
            room(150);
            section('Exam history');
            const cx = { paper: M, date: M + 218, split: M + 300, score: PW - M };
            const head = () => {
                font('helvetica', 'bold', 8, SOFT);
                doc.text('PAPER', cx.paper, y, { charSpace: 0.8 });
                doc.text('DATE', cx.date, y, { charSpace: 0.8 });
                doc.text('RIGHT / PARTIAL / WRONG', cx.split, y, { charSpace: 0.8 });
                doc.text('SCORE', cx.score, y, { align: 'right' });
                y += 8;
                rule(y, INK, 0.8);
                y += 6;
            };
            room(60); head();
            results.forEach(r => {
                const title = doc.splitTextToSize(String(r.testTitle), 200);
                const rowH = Math.max(title.length * 13, 18) + 10;
                if (room(rowH + 4)) { head(); }
                const s = Number(r.score) || 0;
                font('helvetica', 'normal', 10, INK);
                doc.text(title, cx.paper, y + 12);
                font('helvetica', 'normal', 9.5, SOFT);
                doc.text(dateOf(r), cx.date, y + 12);
                doc.text(`${r.correctCount} / ${r.partialCount} / ${r.wrongCount}`, cx.split, y + 12);
                const label = `${s}%`;
                font('helvetica', 'bold', 9.5, scoreRgb(s));
                const w = doc.getTextWidth(label) + 18;
                fill(washFor(s)); doc.roundedRect(cx.score - w, y + 1, w, 17, 8.5, 8.5, 'F');
                doc.text(label, cx.score - w / 2, y + 12.6, { align: 'center' });
                y += rowH;
                rule(y - 4, HAIR, 0.5);
            });
        }

        // ---------- Attempts and retakes ----------
        if (attempts && attempts.length) {
            section('Attempts and retakes');
            attempts.forEach(p => {
                room(24);
                font('helvetica', 'normal', 10, INK);
                const title = doc.splitTextToSize(p.paperTitle, 300)[0];
                doc.text(title, M, y + 11);
                font('helvetica', 'normal', 9.5, SOFT);
                doc.text(`${p.attempts} ${p.attempts === 1 ? 'attempt' : 'attempts'}`, M + 330, y + 11);
                const label = p.approved ? 'Retake approved' : 'Locked until approved';
                font('helvetica', 'bold', 8.5, p.approved ? GOOD : SOFT);
                const w = doc.getTextWidth(label) + 18;
                fill(p.approved ? WASH.good : WASH.none);
                doc.roundedRect(PW - M - w, y, w, 17, 8.5, 8.5, 'F');
                doc.text(label, PW - M - w / 2, y + 11.6, { align: 'center' });
                y += 26;
                rule(y - 6, HAIR, 0.5);
            });
        }

        // ---------- Running footer ----------
        const pages = doc.getNumberOfPages();
        for (let p = 1; p <= pages; p++) {
            doc.setPage(p);
            rule(PH - FOOT, HAIR, 0.6);
            font('helvetica', 'normal', 8, SOFT);
            doc.text(`Cognify NOAH  |  ${student.name}  |  ${className}`, M, PH - FOOT + 16);
            doc.text(`Page ${p} of ${pages}`, PW - M, PH - FOOT + 16, { align: 'right' });
        }

        doc.setProperties({
            title: `Performance report - ${student.name}`,
            subject: `${student.id}, ${className}`,
            author: 'Cognify NOAH',
            creator: 'Cognify NOAH',
        });
        return doc;
    }

    function rgbToHex([r, g, b]) {
        return '#' + [r, g, b].map(v => v.toString(16).padStart(2, '0')).join('');
    }

    window.reportPdf = { build };
}());
