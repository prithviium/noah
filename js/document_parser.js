/**
 * Cognify - NOAH Document Parser & OCR Engine
 * Extracts text and question structures from PDF and Photo/Image test papers
 */

class DocumentParser {
    constructor() {
        this._pdfJsPromise = null;
        this._tesseractPromise = null;
    }

    loadScript(src, integrity) {
        return new Promise((resolve, reject) => {
            const script = document.createElement('script');
            script.src = src;
            // Subresource Integrity: the browser refuses the file if the CDN
            // ever serves anything other than the exact build hashed here.
            script.integrity = integrity;
            script.crossOrigin = 'anonymous';
            script.onload = resolve;
            script.onerror = () => reject(new Error(`Failed to load ${src}`));
            document.head.appendChild(script);
        });
    }

    // PDF.js and Tesseract are admin-upload-only tools (Tesseract in
    // particular ships a large wasm payload), so they're fetched on first
    // actual use here instead of unconditionally in index.html's <head>,
    // where every landing-page visitor would pay for them regardless of
    // whether they ever touch the admin uploader.
    ensurePdfJs() {
        if (window.pdfjsLib) return Promise.resolve();
        if (!this._pdfJsPromise) {
            this._pdfJsPromise = this.loadScript('https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js', 'sha384-/1qUCSGwTur9vjf/z9lmu/eCUYbpOTgSjmpbMQZ1/CtX2v/WcAIKqRv+U1DUCG6e').then(() => {
                window.pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
            });
        }
        return this._pdfJsPromise;
    }

    ensureTesseract() {
        if (window.Tesseract) return Promise.resolve();
        if (!this._tesseractPromise) {
            this._tesseractPromise = this.loadScript('https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js', 'sha384-GJqSu7vueQ9qN0E9yLPb3Wtpd7OrgK8KmYzC8T1IysG1bcvxvIO4qtYR/D3A991F');
        }
        return this._tesseractPromise;
    }

    async parseFile(file) {
        const fileType = file.type || '';
        const fileName = file.name || '';

        let extractedText = '';

        if (fileType.includes('pdf') || fileName.endsWith('.pdf')) {
            await this.ensurePdfJs();
            extractedText = await this.extractTextFromPdf(file);
        } else if (fileType.includes('image') || fileName.match(/\.(png|jpe?g|webp|bmp)$/i)) {
            await this.ensureTesseract();
            extractedText = await this.extractTextFromImage(file);
        } else {
            // Text or fallback file
            extractedText = await file.text();
        }

        return this.parseQuestionsFromText(extractedText, fileName);
    }

    async extractTextFromPdf(file) {
        if (!window.pdfjsLib) {
            console.warn('PDF.js not loaded. Reading plain text stream fallback.');
            return await file.text();
        }

        try {
            const arrayBuffer = await file.arrayBuffer();
            const pdf = await window.pdfjsLib.getDocument({ data: arrayBuffer }).promise;
            let fullText = '';

            for (let pageNum = 1; pageNum <= pdf.numPages; pageNum++) {
                const page = await pdf.getPage(pageNum);
                const textContent = await page.getTextContent();
                const pageText = textContent.items.map(item => item.str).join(' ');
                fullText += `\n--- Page ${pageNum} ---\n` + pageText;
            }

            return fullText;
        } catch (err) {
            console.error('PDF parsing error:', err);
            return await file.text();
        }
    }

    async extractTextFromImage(file) {
        if (!window.Tesseract) {
            console.warn('Tesseract OCR library not loaded. Creating placeholder question prompt.');
            return `Question 1: What is the main subject covered in this uploaded test paper image (${file.name})?\nQuestion 2: Explain the primary concept depicted in the diagram.`;
        }

        try {
            const worker = await window.Tesseract.createWorker('eng');
            const imageUrl = URL.createObjectURL(file);
            const ret = await worker.recognize(imageUrl);
            await worker.terminate();
            URL.revokeObjectURL(imageUrl);

            return ret.data.text;
        } catch (err) {
            console.error('OCR Error:', err);
            return `Question 1: Explain the scientific principles shown in ${file.name}.\nQuestion 2: State the definition of key terms listed in the paper.`;
        }
    }

    parseQuestionsFromText(rawText, fileName) {
        if (!rawText || rawText.trim().length === 0) {
            rawText = "1. State the main definition of the topic in your own words.\n2. Explain the process step by step.";
        }

        // Split text by common question delimiters: "Q1.", "Question 1", "1.", "2.", etc.
        // A solution can follow its question ("Answer: ...", "Solution: ...") or
        // come in a separate section at the end ("Answer Key" / "Solutions").
        // Solutions are kept apart from the question text: the question is
        // what NOAH asks, the solution is what the student's answer is judged by.
        const lines = rawText.split('\n');
        const qRegex = /^(?:Q\s*(\d+)[:.)]?|Question\s*(\d+)[:.)]?|(\d+)[.)])\s*(.*)/i;
        const answerMarkRegex = /^(?:correct\s+)?(?:answer|ans|solution|sol|key)\s*[:.\-]\s*(.*)/i;
        const keyHeadingRegex = /^(?:answer\s*key|answers|solutions?|marking\s*scheme|model\s*answers?)\s*:?\s*$/i;

        const entries = [];
        const keyed = new Map();
        let current = null;
        let target = 'question';
        let inKey = false;

        lines.forEach(line => {
            const trimmed = line.trim();
            if (!trimmed || trimmed.startsWith('---')) return;

            if (keyHeadingRegex.test(trimmed)) {
                inKey = true;
                current = null;
                return;
            }

            const match = trimmed.match(qRegex);
            if (match) {
                const num = parseInt(match[1] || match[2] || match[3], 10);
                const rest = match[4] || '';
                if (inKey) {
                    current = { num, solution: rest };
                    keyed.set(num, current);
                } else {
                    current = { num, question: rest, solution: '' };
                    entries.push(current);
                    target = 'question';
                    this.splitInlineSolution(current);
                    if (current.solution) target = 'solution';
                }
                return;
            }

            if (!current) {
                if (inKey) return;
                current = { num: entries.length + 1, question: trimmed, solution: '' };
                entries.push(current);
                target = 'question';
                return;
            }

            if (inKey) {
                current.solution += ' ' + trimmed;
                return;
            }

            const mark = trimmed.match(answerMarkRegex);
            if (mark) {
                target = 'solution';
                current.solution += ' ' + mark[1];
            } else if (target === 'solution') {
                current.solution += ' ' + trimmed;
            } else {
                current.question += ' ' + trimmed;
                this.splitInlineSolution(current);
                if (current.solution) target = 'solution';
            }
        });

        const rawQuestions = entries.map(entry => {
            const keyedEntry = keyed.get(entry.num);
            const solution = (entry.solution || (keyedEntry && keyedEntry.solution) || '').replace(/\s+/g, ' ').trim();
            return { question: entry.question.replace(/\s+/g, ' ').trim(), solution };
        });

        // Filter and sanitize questions
        const structuredQuestions = rawQuestions
            .filter(q => q.question.length > 8)
            .map((q, idx) => {
                const cleanText = q.question.replace(/^[0-9\.\)\s:]+/, '').trim();
                const solution = q.solution;
                return {
                    id: `q_parsed_${idx + 1}`,
                    text: cleanText.length > 5 ? cleanText : `Question ${idx + 1}: Explain the concept in your own words.`,
                    // The solution is the expected answer; the question text never is.
                    acceptedAnswers: solution ? [solution.toLowerCase().replace(/[^\w\s]/gi, '')] : [],
                    keywords: this.generateKeywords(solution || cleanText),
                    solution,
                    topicTag: this.inferTopic(cleanText, fileName),
                    points: 10
                };
            });

        // Fallback if parsing produced no valid questions
        if (structuredQuestions.length === 0) {
            structuredQuestions.push({
                id: 'q_parsed_1',
                text: `State the key concepts described in the uploaded test paper (${fileName}).`,
                acceptedAnswers: ['key concepts', 'main topic', 'definition'],
                keywords: ['concepts', 'main', 'definition'],
                topicTag: 'General Subject',
                points: 10
            });
        }

        return {
            title: fileName.replace(/\.[^/.]+$/, "").replace(/[-_]/g, ' ') + " Oral Exam",
            questions: structuredQuestions
        };
    }

    splitInlineSolution(entry) {
        const at = entry.question.search(/\s(?:correct\s+)?(?:answer|ans|solution|sol)\s*[:\-]\s*/i);
        if (at < 0) return;
        const tail = entry.question.slice(at).replace(/^\s*(?:correct\s+)?(?:answer|ans|solution|sol)\s*[:\-]\s*/i, '');
        entry.question = entry.question.slice(0, at);
        entry.solution = tail;
    }

    generateKeywords(text) {
        const stopWords = new Set(['what', 'is', 'the', 'a', 'an', 'and', 'or', 'of', 'in', 'to', 'for', 'with', 'on', 'at', 'by', 'from', 'explain', 'describe', 'state', 'how', 'does', 'why']);
        const words = text.toLowerCase().replace(/[^\w\s]/gi, '').split(/\s+/);
        const filtered = words.filter(w => w.length > 3 && !stopWords.has(w));
        return Array.from(new Set(filtered)).slice(0, 8);
    }

    inferTopic(text, fileName) {
        const lower = (text + ' ' + fileName).toLowerCase();
        if (lower.includes('plant') || lower.includes('photosynthesis') || lower.includes('bio')) return 'Plant Biology & Environment';
        if (lower.includes('sun') || lower.includes('planet') || lower.includes('solar') || lower.includes('space')) return 'Solar System & Space';
        if (lower.includes('math') || lower.includes('equation') || lower.includes('fraction') || lower.includes('number')) return 'Mathematics & Numbers';
        if (lower.includes('force') || lower.includes('energy') || lower.includes('motion') || lower.includes('matter')) return 'Physical Science';
        return 'General Studies';
    }
}

window.documentParser = new DocumentParser();
