/**
 * Cognify - NOAH Data Store
 * Talks to the real backend API for accounts, test papers, and student results.
 * Subjects stay a static local reference list (not user data).
 */

const INITIAL_SUBJECTS = [
    { id: 'sci-05', name: 'Science & Environment', code: 'SCI05', icon: 'zap' },
    { id: 'math-05', name: 'Mathematics', code: 'MTH05', icon: 'cpu' },
    { id: 'eng-05', name: 'English & Grammar', code: 'ENG05', icon: 'book' },
    { id: 'sst-05', name: 'Social Studies', code: 'SST05', icon: 'globe' }
];

const TOKEN_KEY = 'cognify_token';

class DataStore {
    getToken() {
        // sessionStorage, not localStorage: cleared when the tab/browser closes,
        // so every fresh visit requires logging in again instead of silently
        // resuming whoever was last logged in on that machine.
        return sessionStorage.getItem(TOKEN_KEY);
    }

    setToken(token) {
        sessionStorage.setItem(TOKEN_KEY, token);
    }

    clearToken() {
        sessionStorage.removeItem(TOKEN_KEY);
    }

    async _fetch(path, options = {}) {
        const headers = { 'Content-Type': 'application/json', ...(options.headers || {}) };
        const token = this.getToken();
        if (token) headers['Authorization'] = `Bearer ${token}`;

        const res = await fetch(`/api${path}`, { ...options, headers });
        if (!res.ok) {
            let message = res.statusText;
            try {
                const data = await res.json();
                // Validation errors (422) come back as a list of {msg, loc}.
                message = Array.isArray(data.detail)
                    ? data.detail.map(d => String(d.msg || '').replace(/^Value error, /, '')).filter(Boolean).join('. ') || message
                    : data.detail || message;
            } catch (e) {
                // response wasn't JSON — keep the status text
            }
            const error = new Error(message);
            error.status = res.status;
            error.retryAfter = Number(res.headers.get('Retry-After')) || 0;
            throw error;
        }
        if (res.status === 204) return null;
        return res.json();
    }

    // --- Subjects ---
    getSubjects() {
        return INITIAL_SUBJECTS;
    }

    // --- Test Papers ---
    getTestPapers() {
        return this._fetch('/papers');
    }

    getPapersForGrade(gradeLevel) {
        const qs = gradeLevel ? `?grade_level=${encodeURIComponent(gradeLevel)}` : '';
        return this._fetch(`/papers${qs}`);
    }

    getTestPaperById(id) {
        return this._fetch(`/papers/${id}`);
    }

    saveTestPaper(paper) {
        return this._fetch('/papers', { method: 'POST', body: JSON.stringify(paper) });
    }

    deleteTestPaper(id) {
        return this._fetch(`/papers/${id}`, { method: 'DELETE' });
    }

    // --- Exam attempts ---
    // The server owns the whole exam: it grades each answer against a rubric
    // the browser never sees, stores those grades, and builds the final
    // result from them. The client only reports transcripts.
    startAttempt(paperId) {
        return this._fetch('/attempts', { method: 'POST', body: JSON.stringify({ paperId }) });
    }

    answerFollowUp(attemptId, questionIndex, transcript, sttConfidence = null) {
        return this._fetch(`/attempts/${attemptId}/questions/${questionIndex}/follow-up`, {
            method: 'POST',
            body: JSON.stringify({ transcript, sttConfidence })
        });
    }

    gradeAnswer(attemptId, questionIndex, transcript, retryCount, sttConfidence = null) {
        return this._fetch(`/attempts/${attemptId}/questions/${questionIndex}/grade`, {
            method: 'POST',
            // The server caps retryCount at 10; a flaky mic can count past that.
            body: JSON.stringify({ transcript, retryCount: Math.min(retryCount, 10), sttConfidence })
        });
    }

    // Tells the teacher something happened during the sitting. Never blocks the exam.
    logExamEvent(attemptId, kind, questionIndex) {
        return this._fetch(`/attempts/${attemptId}/events`, {
            method: 'POST',
            body: JSON.stringify({ kind, questionIndex })
        });
    }

    finishAttempt(attemptId) {
        return this._fetch(`/attempts/${attemptId}/finish`, { method: 'POST' });
    }

    // --- Student Test Results (read-only) ---
    getResults() {
        return this._fetch('/results');
    }

    deleteStudent(userId) {
        return this._fetch(`/results/students/${encodeURIComponent(userId)}`, { method: 'DELETE' });
    }

    resetStudentPassword(userId) {
        return this._fetch(`/results/students/${encodeURIComponent(userId)}/reset-password`, { method: 'POST' });
    }

    changePassword(current, newPassword) {
        return this._fetch('/auth/change-password', { method: 'POST', body: JSON.stringify({ current, new: newPassword }) });
    }

    setAvatar(avatar) {
        return this._fetch('/auth/avatar', { method: 'PUT', body: JSON.stringify({ avatar }) });
    }


    getAudit() {
        return this._fetch('/audit');
    }

    // --- Teachers (owner only) ---
    getTeachers() {
        return this._fetch('/teachers');
    }

    addTeacher(name, email, password) {
        return this._fetch('/teachers', { method: 'POST', body: JSON.stringify({ name, email, password }) });
    }

    removeTeacher(id) {
        return this._fetch(`/teachers/${encodeURIComponent(id)}`, { method: 'DELETE' });
    }

    getAnalytics(paperId) {
        return this._fetch(`/analytics/papers/${encodeURIComponent(paperId)}`);
    }

    getResultsTotal() {
        return this._fetch('/results/total');
    }

    // The export needs the sign-in token, so a plain link won't do: fetch it
    // and hand the browser the file.
    async downloadResultsCsv() {
        const res = await fetch('/api/results/export.csv', { headers: { Authorization: `Bearer ${this.getToken()}` } });
        if (!res.ok) throw new Error('Could not export the results');
        const url = URL.createObjectURL(await res.blob());
        const link = Object.assign(document.createElement('a'), { href: url, download: 'noah-results.csv' });
        document.body.appendChild(link);
        link.click();
        link.remove();
        URL.revokeObjectURL(url);
    }

    getStudents() {
        return this._fetch('/results/students');
    }

    getMyAttemptStatus() {
        return this._fetch('/attempts/mine');
    }

    getStudentAttempts(userId) {
        return this._fetch(`/retakes/${encodeURIComponent(userId)}`);
    }

    approveRetake(userId, paperId) {
        return this._fetch(`/retakes/${encodeURIComponent(userId)}/${encodeURIComponent(paperId)}`, { method: 'POST' });
    }

    revokeRetake(userId, paperId) {
        return this._fetch(`/retakes/${encodeURIComponent(userId)}/${encodeURIComponent(paperId)}`, { method: 'DELETE' });
    }

    // What was asked, what the student said and how it was graded. A student
    // gets their own; a teacher gets any, plus the grader details.
    getResultAnswers(resultId) {
        return this._fetch(`/results/${encodeURIComponent(resultId)}/answers`);
    }

    getResultEvents(resultId) {
        return this._fetch(`/results/${encodeURIComponent(resultId)}/events`);
    }

    adjustAnswer(resultId, questionIndex, score, reason) {
        return this._fetch(`/results/${encodeURIComponent(resultId)}/answers/${questionIndex}`, {
            method: 'PUT',
            body: JSON.stringify({ score, reason })
        });
    }

    getResultsForStudent() {
        return this._fetch('/results/mine');
    }

}

window.dataStore = new DataStore();
