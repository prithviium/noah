/**
 * Cognify - NOAH Main Application Controller (v4.0)
 * Manages full-screen NOAH particle kiosk, role auth permissions, document uploads, and cinematic Ultron video rush login transition.
 */

class AppController {
    constructor() {
        this.currentView = 'landing';
        this.widgetOpen = false;
        
        // Student exam session state (see newExamSession)
        this.examSession = this.newExamSession();

        this.pendingParsedPaper = null;

        document.addEventListener('DOMContentLoaded', () => this.init());
    }

    async init() {
        // Wait for any stored login token to be validated against the backend
        // before binding events or rendering anything auth-dependent.
        await window.authManager.ready;
        try {
            await this.startUp();
        } finally {
            this.hideLoader();
        }
    }

    // Takes the loading screen away once the font has loaded and the first view is ready.
    async hideLoader() {
        const loader = document.getElementById('siteLoader');
        if (!loader) return;
        try { await document.fonts.ready; } catch (e) { /* no font API: just hide it */ }
        loader.classList.add('is-done');
        setTimeout(() => loader.remove(), 500);
    }

    // ?embed=student|admin: NOAH shown inside the Cognify site. Opens straight to
    // that role's sign-in and hides the chrome that would jump to the other role.
    applyEmbedMode() {
        const role = new URLSearchParams(location.search).get('embed');
        if (role !== 'student' && role !== 'admin') return;
        this.embedRole = role;
        document.documentElement.dataset.embed = role;
        if (role === 'admin') {
            this.waitForCognifyLogin();
            return;
        }
        this.switchView('student-kiosk');
    }

    // Inside the Cognify admin page the parent hands over the admin's Supabase
    // session and the backend checks it, so there is no second sign-in. If nothing
    // arrives, or it is rejected, the normal admin sign-in opens instead.
    waitForCognifyLogin() {
        const trusted = (origin) => [
            'https://cognify-navigator.thinkitedtech.workers.dev',
            'https://cognifyinstitute.com',
            'https://www.cognifyinstitute.com'
        ].includes(origin) || /^http:\/\/localhost(:\d+)?$/.test(origin);
        let settled = false;
        let fallback;
        const finish = () => {
            if (settled) return;
            settled = true;
            this.updateUserAuthHeaderUI();
            this.switchView('staff-dashboard');
        };
        window.addEventListener('message', async (e) => {
            if (settled || e.source !== window.parent || e.data?.type !== 'cognify-auth' || !trusted(e.origin)) return;
            clearTimeout(fallback); // the sign-in check can outlast the 4s fallback; don't open the form under it
            try {
                await window.authManager.loginWithCognify(String(e.data.token || ''));
            } catch (err) {
                // not a Cognify admin: fall through to the sign-in form
            }
            finish();
        });
        let parentOrigin = '';
        try {
            parentOrigin = location.ancestorOrigins?.[0] || (document.referrer ? new URL(document.referrer).origin : '');
        } catch (err) { /* no usable referrer */ }
        if (trusted(parentOrigin)) window.parent.postMessage({ type: 'noah-ready' }, parentOrigin);
        fallback = setTimeout(finish, 4000);
    }

    async startUp() {
        this.bindActionButtons();
        this.bindNavigationEvents();
        this.bindMobileNavToggle();
        this.bindAuthEvents();
        this.bindWidgetEvents();
        this.bindExamEvents();
        this.bindAdminEvents();
        this.bindReviewEvents();
        this.bindFileUploadEvents();
        this.applyEmbedMode();

        this.updateUserAuthHeaderUI();
        await this.renderSubjectAndPapers();
        await this.renderStaffDashboard();

        this.setActiveNav(this.currentView);
        this.bindGlassSheen();
        this.revealIn(document.getElementById(`view-${this.currentView}`));
    }

    // Escapes anything user- or admin-supplied before it is interpolated
    // into an innerHTML template (names, paper titles, transcripts, topics).
    esc(value) {
        return String(value ?? '').replace(/[&<>"']/g, ch => (
            { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]
        ));
    }

    // Results carry an ISO UTC timestamp; show it in the viewer's own time zone.
    when(iso) {
        const d = new Date(iso);
        return isNaN(d) ? String(iso ?? '') : d.toLocaleString(undefined, { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
    }

    // Staggered spring cascade for everything marked [data-reveal] inside
    // `root`. Transform/opacity only; skipped entirely under reduced motion
    // or when Motion failed to load, so content is never left hidden.
    revealIn(root) {
        if (!root || !window.Motion || this.prefersReducedMotion()) return;
        const items = root.querySelectorAll('[data-reveal]');
        if (!items.length) return;
        window.Motion.animate(
            items,
            { opacity: [0, 1], y: [16, 0] },
            { type: 'spring', stiffness: 100, damping: 20, delay: window.Motion.stagger(0.07) }
        );
    }

    // The specular sheen on glass follows the pointer: only the CSS variables
    // change, so it costs no layout. Skipped on touch and under reduced motion.
    bindGlassSheen() {
        if (this.prefersReducedMotion() || !window.matchMedia('(hover: hover)').matches) return;
        let frame = 0;
        document.addEventListener('pointermove', (e) => {
            const el = e.target.closest && e.target.closest('.glass, .panel, .btn, .nav-link');
            if (!el) return;
            cancelAnimationFrame(frame);
            frame = requestAnimationFrame(() => {
                const r = el.getBoundingClientRect();
                el.style.setProperty('--mx', `${e.clientX - r.left}px`);
                el.style.setProperty('--my', `${e.clientY - r.top}px`);
            });
        }, { passive: true });
    }

    setActiveNav(viewName) {
        // Drives the board's hue (see :root[data-view] in tailwind.src.css).
        document.documentElement.dataset.view = viewName;
        document.querySelectorAll('[data-view-target]').forEach(btn => {
            if (btn.getAttribute('data-view-target') === viewName) {
                btn.setAttribute('aria-current', 'page');
            } else {
                btn.removeAttribute('aria-current');
            }
        });
    }

    // Respects the same reduced-motion preference audioVisualizer.js already
    // applies to the particle system, for every Motion-driven UI animation.
    prefersReducedMotion() {
        return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    }

    // Thin wrapper around window.Motion.animate(): jumps straight to the
    // final frame when Motion failed to load (CDN down) or the user prefers
    // reduced motion, so every call site gets a consistent `.finished`
    // promise to await instead of guessing a matching setTimeout duration.
    motionAnimate(el, keyframes, options) {
        if (!window.Motion) {
            const finalState = {};
            for (const key in keyframes) {
                const val = keyframes[key];
                finalState[key] = Array.isArray(val) ? val[val.length - 1] : val;
            }
            Object.assign(el.style, finalState);
            return { finished: Promise.resolve() };
        }
        if (this.prefersReducedMotion()) {
            return window.Motion.animate(el, keyframes, { ...options, duration: 0 });
        }
        return window.Motion.animate(el, keyframes, options);
    }

    // --- Cinematic Login Rush Transition ---
    playCinematicLoginTransition(targetView, onComplete) {
        const heroContent = document.getElementById('landingHeroContent');
        const authModal = document.getElementById('authModal');

        if (authModal) authModal.classList.add('hidden');

        // Fade + scale out the hero text.
        if (heroContent) {
            heroContent.style.pointerEvents = 'none';
            this.motionAnimate(heroContent, { opacity: [1, 0], scale: [1, 1.1] }, { duration: 0.5, ease: 'easeIn' });
        }

        // Switch once the hero text has faded out.
        const finishSequence = () => {
            this.switchView(targetView);

            if (heroContent) {
                heroContent.style.pointerEvents = '';
                this.motionAnimate(heroContent, { opacity: [0, 1], scale: [1.1, 1] }, { duration: 0.5, ease: 'easeOut' });
            }
            if (onComplete) onComplete();
        };

        setTimeout(finishSequence, 500);
    }

    // --- Navigation & View Switching ---
    async switchView(viewName) {
        if (viewName === 'staff-dashboard' && !window.authManager.isAdmin()) {
            this.openAuthModal('admin');
            return;
        }
        if (viewName === 'student-kiosk' && !window.authManager.isStudent()) {
            this.openAuthModal('student');
            return;
        }

        this.currentView = viewName;
        document.querySelectorAll('.view-panel').forEach(el => el.classList.add('hidden'));

        const targetView = document.getElementById(`view-${viewName}`);
        if (targetView) {
            targetView.classList.remove('hidden');
        }

        this.setActiveNav(viewName);
        this.revealIn(targetView);
        window.scrollTo({ top: 0, behavior: 'smooth' });

        if (viewName === 'student-kiosk') {
            await this.renderSubjectAndPapers();
        } else if (viewName === 'staff-dashboard') {
            await this.renderStaffDashboard();
        }
    }

    // The page has no inline onclick attributes (the CSP forbids them): buttons
    // carry data-action and are handled here.
    bindActionButtons() {
        const actions = {
            'home': () => this.switchView('landing'),
            'logout': () => this.handleLogout(),
            'print': () => window.print(),
            'back-to-portal': () => {
                this.switchView('student-kiosk');
                document.getElementById('examResultStep').classList.add('hidden');
                document.getElementById('studentDetailStep').classList.remove('hidden');
            },
            'start-voice-exam': () => {
                this.switchView('student-kiosk');
                document.getElementById('widgetCloseBtn').click();
            },
        };
        document.addEventListener('click', (e) => {
            const el = e.target.closest && e.target.closest('[data-action]');
            const run = el && actions[el.dataset.action];
            if (run) run();
        });
    }

    bindNavigationEvents() {
        document.getElementById('adminDashboardToggle')?.addEventListener('click', () => this.toggleAdminStudentPage());
        document.getElementById('studentDashboardToggle')?.addEventListener('click', () => this.toggleStudentDashboard());
        document.getElementById('profileSettingsToggle')?.addEventListener('click', () => this.toggleProfileSettings());
        document.getElementById('avatarFile')?.addEventListener('change', (e) => this.uploadAvatar(e.target.files[0]));
        document.getElementById('avatarRemove')?.addEventListener('click', () => this.saveAvatar(null));
        document.querySelectorAll('[data-view-target]').forEach(btn => {
            btn.addEventListener('click', (e) => {
                const target = e.currentTarget.getAttribute('data-view-target');

                const needsStudentAuth = target === 'student-kiosk' && !window.authManager.isStudent();
                const needsAdminAuth = target === 'staff-dashboard' && !window.authManager.isAdmin();
                if (needsStudentAuth || needsAdminAuth) {
                    this.openAuthModal(needsAdminAuth ? 'admin' : 'student');
                    return;
                }

                if (this.currentView === 'landing' && (target === 'student-kiosk' || target === 'staff-dashboard')) {
                    this.playCinematicLoginTransition(target);
                } else {
                    this.switchView(target);
                }
            });
        });
    }

    bindMobileNavToggle() {
        const toggleBtn = document.getElementById('mobileNavToggleBtn');
        const menu = document.getElementById('mobileNavMenu');
        if (!toggleBtn || !menu) return;

        const closeMenu = () => {
            menu.classList.add('hidden');
            toggleBtn.setAttribute('aria-expanded', 'false');
        };

        toggleBtn.addEventListener('click', () => {
            const isOpen = !menu.classList.contains('hidden');
            menu.classList.toggle('hidden', isOpen);
            toggleBtn.setAttribute('aria-expanded', String(!isOpen));
        });

        // Each mobile item already gets its nav behavior from the
        // [data-view-target] listener bound in bindNavigationEvents() above;
        // this just closes the menu afterward so it doesn't stay open across
        // a view switch.
        menu.querySelectorAll('[data-view-target]').forEach(btn => {
            btn.addEventListener('click', closeMenu);
        });

        // Escape closes the menu and returns focus to the toggle button
        // (a keyboard user who opened it via Enter/Space shouldn't lose
        // their place in the page).
        document.addEventListener('keydown', (e) => {
            if (e.key === 'Escape' && !menu.classList.contains('hidden')) {
                closeMenu();
                toggleBtn.focus();
            }
        });

        // Clicking anywhere outside the menu/toggle closes it, matching the
        // disclosure pattern users expect from a mobile nav.
        document.addEventListener('click', (e) => {
            if (menu.classList.contains('hidden')) return;
            if (!menu.contains(e.target) && !toggleBtn.contains(e.target)) closeMenu();
        });
    }

    // --- Auth UI Management ---
    updateUserAuthHeaderUI() {
        // The floating NOAH widget is student-only — only visible while logged in as a student.
        const widgetContainer = document.getElementById('noahWidgetContainer');
        if (widgetContainer) {
            widgetContainer.classList.toggle('hidden', !window.authManager.isStudent());
        }
    }

    // Disables the form's submit button and relabels it while a request runs, so
    // a slow connection reads as "working" and a second click can't resubmit.
    async withPending(form, label, task) {
        const btn = form.querySelector('button[type="submit"]');
        if (btn && btn.disabled) return;
        const original = btn ? btn.textContent : '';
        if (btn) { btn.disabled = true; btn.textContent = label; }
        try {
            return await task();
        } finally {
            if (btn) { btn.disabled = false; btn.textContent = original; }
        }
    }

    bindAuthEvents() {
        const authModal = document.getElementById('authModal');
        const closeAuthModal = document.getElementById('closeAuthModalBtn');
        const studentLoginForm = document.getElementById('studentLoginForm');
        const studentSignupForm = document.getElementById('studentSignupForm');
        const adminLoginForm = document.getElementById('adminLoginForm');
        const showStudentSignupBtn = document.getElementById('showStudentSignupBtn');
        const showStudentLoginBtn = document.getElementById('showStudentLoginBtn');

        if (closeAuthModal) {
            closeAuthModal.addEventListener('click', () => this.closeAuthModal());
        }

        // Clicking the backdrop (not the panel itself) closes the modal.
        authModal.addEventListener('click', (e) => {
            if (e.target === authModal) this.closeAuthModal();
        });

        // Escape closes the modal; Tab is trapped inside the panel so focus
        // can't silently leave a fixed, screen-covering overlay.
        document.addEventListener('keydown', (e) => {
            if (authModal.classList.contains('hidden')) return;
            if (e.key === 'Escape') {
                this.closeAuthModal();
            } else if (e.key === 'Tab') {
                this.trapFocus(e, document.getElementById('authModalPanel'));
            }
        });

        if (showStudentSignupBtn) {
            showStudentSignupBtn.addEventListener('click', () => this.showAuthForm('student-signup'));
        }

        if (showStudentLoginBtn) {
            showStudentLoginBtn.addEventListener('click', () => this.showAuthForm('student-login'));
        }

        if (studentLoginForm) {
            studentLoginForm.addEventListener('submit', async (e) => {
                e.preventDefault();
                const email = document.getElementById('loginStudentEmail').value.trim();
                const password = document.getElementById('loginStudentPassword').value;
                await this.withPending(studentLoginForm, 'Signing in…', async () => {
                    try {
                        await window.authManager.loginStudent(email, password);
                        this.updateUserAuthHeaderUI();
                        this.playCinematicLoginTransition('student-kiosk');
                    } catch (err) {
                        alert(err.message || 'Login failed. Please check your email and password.');
                    }
                });
            });
        }

        if (studentSignupForm) {
            // Only deployments that set STUDENT_SIGNUP_CODE show the field.
            window.authManager.signupCodeRequired().then(required => {
                document.getElementById('signupCodeField').classList.toggle('hidden', !required);
                document.getElementById('signupCode').required = required;
            });
            studentSignupForm.addEventListener('submit', async (e) => {
                e.preventDefault();
                const name = document.getElementById('signupStudentName').value.trim();
                const email = document.getElementById('signupStudentEmail').value.trim();
                const password = document.getElementById('signupStudentPassword').value;
                const id = document.getElementById('signupStudentId').value.trim();
                const grade = document.getElementById('signupStudentGrade').value;
                const code = document.getElementById('signupCode').value.trim();
                await this.withPending(studentSignupForm, 'Creating account…', async () => {
                    try {
                        await window.authManager.signupStudent(email, password, name, id, grade, code, document.getElementById('signupConsent').checked);
                        this.updateUserAuthHeaderUI();
                        this.playCinematicLoginTransition('student-kiosk');
                    } catch (err) {
                        alert(err.message || 'Could not create your account. Please try again.');
                    }
                });
            });
        }

        const changePasswordForm = document.getElementById('changePasswordForm');
        if (changePasswordForm) {
            changePasswordForm.addEventListener('submit', async (e) => {
                e.preventDefault();
                await this.withPending(changePasswordForm, 'Saving…', async () => {
                    try {
                        await window.dataStore.changePassword(document.getElementById('currentPassword').value, document.getElementById('newPassword').value);
                        changePasswordForm.reset();
                        const user = window.authManager.getCurrentUser();
                        if (user) user.mustChangePassword = false;
                        document.getElementById('mustChangeNotice').classList.add('hidden');
                        this.toggleProfileSettings(false);
                        alert('Your password has been changed.');
                    } catch (err) {
                        alert(err.message || 'Could not change your password.');
                    }
                });
            });
        }

        if (adminLoginForm) {
            // Teachers sign in with email and password; the passkey is the owner's.
            document.getElementById('toggleOwnerLoginBtn').addEventListener('click', (e) => {
                const owner = document.getElementById('ownerPasskeyField').classList.contains('hidden');
                document.getElementById('ownerPasskeyField').classList.toggle('hidden', !owner);
                document.getElementById('teacherLoginFields').classList.toggle('hidden', owner);
                document.getElementById('authAdminPasskey').required = owner;
                document.getElementById('authTeacherEmail').required = !owner;
                document.getElementById('authTeacherPassword').required = !owner;
                e.currentTarget.textContent = owner ? 'Sign in with a teacher account instead' : 'Sign in with the owner passkey instead';
            });
            adminLoginForm.addEventListener('submit', async (e) => {
                e.preventDefault();
                const owner = !document.getElementById('ownerPasskeyField').classList.contains('hidden');
                await this.withPending(adminLoginForm, 'Checking…', async () => {
                    const res = owner
                        ? await window.authManager.loginAsAdmin(document.getElementById('authAdminPasskey').value.trim())
                        : await window.authManager.loginAsTeacher(document.getElementById('authTeacherEmail').value.trim(), document.getElementById('authTeacherPassword').value);
                    if (res.success) {
                        this.updateUserAuthHeaderUI();
                        this.playCinematicLoginTransition('staff-dashboard');
                    } else {
                        alert(res.message);
                    }
                });
            });
        }
    }

    handleLogout() {
        window.authManager.logout();
        // A shared computer: the next student must never see this one's result.
        document.getElementById('examResultStep').classList.add('hidden');
        document.getElementById('studentDetailStep').classList.remove('hidden');
        this.updateUserAuthHeaderUI();
        this.switchView('landing');
        if (this.embedRole) this.openAuthModal(this.embedRole === 'admin' ? 'admin' : 'student');

        // This is a single-page app, so the auth forms are never recreated —
        // without an explicit reset, a logged-out user's email/password stay
        // sitting in the DOM and reopening the modal lets them straight back
        // in with just Enter.
        ['studentLoginForm', 'studentSignupForm', 'adminLoginForm'].forEach(id => {
            const form = document.getElementById(id);
            if (form) form.reset();
        });
    }

    // Shows exactly one of the three auth forms, hiding the other two, and
    // points the dialog's accessible name at that form's own heading so
    // screen readers announce "Student Log In" / "Create Student Account" /
    // "Institute Admin Access" instead of a stale or blank name.
    showAuthForm(mode) {
        document.getElementById('studentLoginForm').classList.toggle('hidden', mode !== 'student-login');
        document.getElementById('studentSignupForm').classList.toggle('hidden', mode !== 'student-signup');
        document.getElementById('adminLoginForm').classList.toggle('hidden', mode !== 'admin');

        const headingIds = { 'student-login': 'authModalHeadingLogin', 'student-signup': 'authModalHeadingSignup', 'admin': 'authModalHeadingAdmin' };
        const panel = document.getElementById('authModalPanel');
        if (panel) panel.setAttribute('aria-labelledby', headingIds[mode]);

        // Move focus to the first field of the now-visible form so keyboard/
        // screen reader users land somewhere useful instead of on a hidden form.
        const firstField = document.querySelector(`#${mode === 'admin' ? 'adminLoginForm' : mode === 'student-signup' ? 'studentSignupForm' : 'studentLoginForm'} input`);
        if (firstField) firstField.focus();
    }

    openAuthModal(defaultMode = 'student') {
        const authModal = document.getElementById('authModal');
        const panel = document.getElementById('authModalPanel');

        this.lastFocusedBeforeModal = document.activeElement;
        authModal.classList.remove('hidden');
        if (defaultMode === 'admin') {
            this.showAuthForm('admin');
        } else {
            this.showAuthForm('student-login');
        }

        this.motionAnimate(authModal, { opacity: [0, 1] }, { duration: 0.2, ease: 'easeOut' });
        this.motionAnimate(panel, { opacity: [0, 1], scale: [0.96, 1] }, { type: 'spring', bounce: 0.2, visualDuration: 0.3 });
    }

    async closeAuthModal() {
        const authModal = document.getElementById('authModal');
        const panel = document.getElementById('authModalPanel');

        await Promise.all([
            this.motionAnimate(authModal, { opacity: [1, 0] }, { duration: 0.15, ease: 'easeIn' }).finished,
            this.motionAnimate(panel, { opacity: [1, 0], scale: [1, 0.96] }, { duration: 0.15, ease: 'easeIn' }).finished
        ]);
        authModal.classList.add('hidden');

        // Return focus to whatever triggered the modal (e.g. the nav button)
        // instead of leaving it on a now-hidden close button.
        if (this.lastFocusedBeforeModal && document.body.contains(this.lastFocusedBeforeModal)) {
            this.lastFocusedBeforeModal.focus();
        }
    }

    // Keeps Tab/Shift+Tab cycling within `container` while a modal is open,
    // since the container sits inside a fixed full-screen overlay that
    // otherwise lets focus escape into content hidden behind it.
    trapFocus(e, container) {
        const focusable = container.querySelectorAll('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])');
        const visible = Array.from(focusable).filter(el => el.offsetParent !== null);
        if (visible.length === 0) return;
        const first = visible[0];
        const last = visible[visible.length - 1];

        if (e.shiftKey && document.activeElement === first) {
            e.preventDefault();
            last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
            e.preventDefault();
            first.focus();
        }
    }

    // --- PDF & Photo File Upload Events ---
    bindFileUploadEvents() {
        const dropZone = document.getElementById('pdfPhotoDropZone');
        const fileInput = document.getElementById('pdfPhotoFileInput');
        const publishParsedPaperBtn = document.getElementById('publishParsedPaperBtn');
        const questionList = document.getElementById('extractedQuestionsList');
        document.getElementById('addParsedQuestionBtn').addEventListener('click', () => {
            questionList.insertAdjacentHTML('beforeend', this.questionEditorHtml());
            this.renumberQuestionEditors();
            questionList.lastElementChild.querySelector('[data-field="text"]').focus();
        });
        questionList.addEventListener('click', (e) => {
            const block = e.target.closest('[data-q]');
            if (!block) return;
            if (e.target.closest('[data-remove-q]')) {
                const next = block.nextElementSibling || block.previousElementSibling;
                block.remove();
                this.renumberQuestionEditors();
                // Keep the keyboard in the list rather than dropping it to the page top.
                (next ? next.querySelector('[data-remove-q]') : document.getElementById('addParsedQuestionBtn')).focus();
            } else if (e.target.closest('[data-suggest-keywords]')) {
                const answer = block.querySelector('[data-field="solution"]').value;
                const field = block.querySelector('[data-field="keywords"]');
                field.value = window.documentParser.generateKeywords(answer, this.pendingParsedPaper?.language || 'en').join(', ');
                field.focus();
            }
        });

        if (!dropZone || !fileInput) return;

        dropZone.addEventListener('click', () => fileInput.click());

        dropZone.addEventListener('dragover', (e) => {
            e.preventDefault();
            dropZone.classList.add('border-ink!', 'bg-sunken!');
        });

        dropZone.addEventListener('dragleave', () => {
            dropZone.classList.remove('border-ink!', 'bg-sunken!');
        });

        dropZone.addEventListener('drop', (e) => {
            e.preventDefault();
            dropZone.classList.remove('border-ink!', 'bg-sunken!');
            if (e.dataTransfer.files && e.dataTransfer.files[0]) {
                this.handleFileSelected(e.dataTransfer.files[0]);
            }
        });

        fileInput.addEventListener('change', (e) => {
            if (e.target.files && e.target.files[0]) {
                this.handleFileSelected(e.target.files[0]);
            }
        });

        if (publishParsedPaperBtn) {
            publishParsedPaperBtn.addEventListener('click', async () => {
                if (!this.pendingParsedPaper) return;
                const questions = this.readQuestionEditors();
                if (!questions) return;

                const customTitle = document.getElementById('parsedPaperTitleInput').value.trim();
                const customGrade = document.getElementById('parsedPaperGradeSelect').value;
                const customSubject = document.getElementById('parsedPaperSubjectSelect').value;
                const limit = document.getElementById('parsedPaperTimeLimit').value;
                // datetime-local is the teacher's local time; the server stores UTC.
                const utc = id => { const v = document.getElementById(id).value; return v ? new Date(v).toISOString() : null; };

                const finalPaper = {
                    subjectId: customSubject,
                    title: customTitle || this.pendingParsedPaper.title,
                    gradeLevel: customGrade,
                    active: true,
                    durationMinutes: 10,
                    timeLimitMinutes: limit ? Number(limit) : null,
                    practice: document.getElementById('parsedPaperPractice').checked,
                    language: this.pendingParsedPaper.language || 'en',
                    opensAt: utc('parsedPaperOpensAt'),
                    closesAt: utc('parsedPaperClosesAt'),
                    questions
                };

                try {
                    await window.dataStore.saveTestPaper(finalPaper);
                    alert(`Paper "${finalPaper.title}" (${finalPaper.questions.length} questions) published to ${customGrade} students successfully!`);

                    document.getElementById('extractedQuestionsPreviewContainer').classList.add('hidden');
                    ['parsedPaperTimeLimit', 'parsedPaperOpensAt', 'parsedPaperClosesAt'].forEach(id => { document.getElementById(id).value = ''; });
                    document.getElementById('parsedPaperPractice').checked = false;
                    this.pendingParsedPaper = null;
                    fileInput.value = '';

                    await this.renderSubjectAndPapers();
                    await this.renderStaffDashboard();
                } catch (err) {
                    alert(err.message || 'Could not publish this paper.');
                }
            });
        }
    }

    // One extracted question as a form the teacher can correct before publishing.
    questionEditorHtml(q = {}) {
        const id = `pq${this.questionEditorSeq = (this.questionEditorSeq || 0) + 1}`;
        const lang = this.pendingParsedPaper?.language === 'hi' ? ' lang="hi"' : '';
        return `
            <div class="rule-row grid gap-3 py-5" data-q data-points="${this.esc(q.points || 10)}">
                <div class="flex items-center justify-between gap-3">
                    <span class="eyebrow" data-q-num>Question</span>
                    <button type="button" data-remove-q class="btn btn-outline btn-sm">Remove</button>
                </div>
                <div>
                    <label for="${id}-text" class="field-label">Question NOAH asks</label>
                    <textarea id="${id}-text" data-field="text" rows="2" maxlength="4000" class="field field-rect resize-y"${lang}>${this.esc(q.text || '')}</textarea>
                </div>
                <div>
                    <label for="${id}-solution" class="field-label">Expected answer <span class="font-normal">(students never see it)</span></label>
                    <textarea id="${id}-solution" data-field="solution" rows="2" maxlength="4000" class="field field-rect resize-y"${lang}>${this.esc(q.solution || '')}</textarea>
                </div>
                <div class="grid items-end gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,12rem)]">
                    <div>
                        <div class="flex items-baseline justify-between gap-3">
                            <label for="${id}-keywords" class="field-label">Keywords a good answer says <span class="font-normal">(comma separated)</span></label>
                            <button type="button" data-suggest-keywords class="link mb-1.5 shrink-0 text-xs underline underline-offset-2">Take from the answer</button>
                        </div>
                        <input id="${id}-keywords" data-field="keywords" type="text" class="field field-rect" value="${this.esc((q.keywords || []).join(', '))}"${lang}>
                    </div>
                    <div>
                        <label for="${id}-topic" class="field-label">Topic</label>
                        <input id="${id}-topic" data-field="topicTag" type="text" maxlength="100" class="field field-rect" value="${this.esc(q.topicTag || '')}">
                    </div>
                </div>
                <p data-q-error class="hidden text-xs text-bad" role="alert"></p>
            </div>`;
    }

    renumberQuestionEditors() {
        const blocks = [...document.querySelectorAll('#extractedQuestionsList [data-q]')];
        blocks.forEach((b, i) => {
            b.querySelector('[data-q-num]').textContent = `Question ${i + 1}`;
            b.querySelector('[data-remove-q]').setAttribute('aria-label', `Remove question ${i + 1}`);
        });
    }

    // Reads the edited questions back; marks and focuses the first problem, or returns the list.
    readQuestionEditors() {
        const errorBox = document.getElementById('publishParsedPaperError');
        const blocks = [...document.querySelectorAll('#extractedQuestionsList [data-q]')];
        let firstBad = null;
        const questions = blocks.map(b => {
            const get = f => b.querySelector(`[data-field="${f}"]`).value.trim();
            const text = get('text');
            const solution = get('solution');
            const keywords = get('keywords').split(',').map(k => k.trim()).filter(Boolean).slice(0, 50);
            const problem = text.length < 3 ? 'Write the question NOAH should ask.'
                : !solution && !keywords.length ? 'Add the expected answer or some keywords, so NOAH can mark this question.' : '';
            const err = b.querySelector('[data-q-error]');
            err.textContent = problem;
            err.classList.toggle('hidden', !problem);
            if (problem && !firstBad) firstBad = b.querySelector(text.length < 3 ? '[data-field="text"]' : '[data-field="solution"]');
            return {
                text,
                points: Number(b.dataset.points) || 10,
                keywords,
                // The grader compares against the answer's words, so it is stored plain.
                acceptedAnswers: solution ? [solution.toLowerCase().replace(/[^\p{L}\p{M}\p{N}\s]/gu, ' ').replace(/\s+/g, ' ').trim()] : [],
                topicTag: get('topicTag') || 'General Studies',
            };
        });
        const problem = !blocks.length ? 'Add at least one question.' : firstBad ? 'Some questions need fixing: see the notes in red.' : '';
        errorBox.textContent = problem;
        errorBox.classList.toggle('hidden', !problem);
        if (firstBad) firstBad.focus();
        return problem ? null : questions;
    }

    async handleFileSelected(file) {
        const statusBox = document.getElementById('fileParsingStatus');
        statusBox.classList.remove('hidden');
        statusBox.innerText = `NOAH is processing and OCR-parsing document "${file.name}"... Please wait.`;

        try {
            const language = document.getElementById('paperLanguageSelect').value;
            const parsedData = await window.documentParser.parseFile(file, language);
            parsedData.language = language;
            this.pendingParsedPaper = parsedData;

            statusBox.classList.add('hidden');

            const previewContainer = document.getElementById('extractedQuestionsPreviewContainer');
            previewContainer.classList.remove('hidden');

            document.getElementById('parsedPaperTitleInput').value = parsedData.title;
            
            const qList = document.getElementById('extractedQuestionsList');
            qList.innerHTML = parsedData.questions.map(q => this.questionEditorHtml(q)).join('');
            this.renumberQuestionEditors();
            document.getElementById('publishParsedPaperError').classList.add('hidden');

        } catch (err) {
            console.error('File parse error:', err);
            statusBox.innerText = `Error parsing file: ${err.message}`;
        }
    }

    // --- Floating Widget Handlers ---
    bindWidgetEvents() {
        const toggleBtn = document.getElementById('widgetToggleBtn');
        const widgetWindow = document.getElementById('noahWidgetWindow');
        const closeBtn = document.getElementById('widgetCloseBtn');

        // Animates out then hides — using the animation's own `.finished`
        // promise instead of a setTimeout guessed to match a CSS duration,
        // which previously cut the fade-out short by 100ms.
        const closeWidget = async () => {
            this.widgetOpen = false;
            if (window.voiceEngine) window.voiceEngine.stopSpeaking();
            if (toggleBtn) toggleBtn.setAttribute('aria-expanded', 'false');

            await this.motionAnimate(widgetWindow, { opacity: [1, 0], scale: [1, 0.95] }, { type: 'spring', bounce: 0.2, visualDuration: 0.2 }).finished;
            widgetWindow.classList.add('hidden');
            if (toggleBtn) toggleBtn.focus();
        };

        if (toggleBtn) {
            toggleBtn.addEventListener('click', async () => {
                this.widgetOpen = !this.widgetOpen;
                if (this.widgetOpen) {
                    widgetWindow.classList.remove('hidden');
                    toggleBtn.setAttribute('aria-expanded', 'true');
                    if (window.voiceEngine) {
                        window.voiceEngine.speak("Hi, I'm NOAH. Pick a paper whenever you're ready, and I'll ask you the questions.");
                    }
                    await this.motionAnimate(widgetWindow, { opacity: [0, 1], scale: [0.95, 1] }, { type: 'spring', bounce: 0.2, visualDuration: 0.3 }).finished;
                    if (closeBtn) closeBtn.focus();
                } else {
                    closeWidget();
                }
            });
        }

        if (closeBtn) {
            closeBtn.addEventListener('click', closeWidget);
        }

        document.addEventListener('keydown', (e) => {
            if (e.key === 'Escape' && this.widgetOpen) closeWidget();
        });
    }

    // --- Subject & Paper Rendering for Logged-In Student ---
    async renderSubjectAndPapers() {
        const currentUser = window.authManager.getCurrentUser();
        if (!currentUser || currentUser.role !== 'student') return;
        const userGrade = currentUser.gradeLevel || 'Class 5';

        // The name, class and ID are already known from sign-in: show them
        // straight away instead of after the lists have loaded.
        document.getElementById('displayStudentName').innerText = currentUser.studentName || 'Student';
        document.getElementById('displayStudentGrade').innerText = currentUser.gradeLevel || 'Class 5';
        document.getElementById('displayStudentId').innerText = currentUser.studentId || '—';
        this.showAvatar(currentUser.avatar);
        this.toggleStudentDashboard(false);

        // Papers, attempt status and past results are independent: fetch together.
        const historyDone = this.renderStudentHistory();
        const [gradePapers, status] = await Promise.all([
            window.dataStore.getPapersForGrade(userGrade),
            // Status is only for display; the server enforces the lock either way.
            window.dataStore.getMyAttemptStatus().catch(() => null)
        ]);
        const attempted = new Set(status ? status.attemptedPaperIds : []);
        const approved = new Set(status ? status.approvedPaperIds : []);
        const widgetSelect = document.getElementById('widgetPaperSelect');
        const studentPapersList = document.getElementById('studentAssignedPapersList');

        const subjectSel = document.getElementById('paperSubjectFilter');
        const searchEl = document.getElementById('paperSearch');
        const renderPapers = () => {
            const subject = subjectSel.value;
            searchEl.disabled = !subject;
            if (!subject) {
                studentPapersList.innerHTML = '<p class="py-5 text-sm text-muted">Choose a subject to see its papers.</p>';
                return;
            }
            const q = searchEl.value.trim().toLowerCase();
            const shown = gradePapers.filter(p => p.subjectId === subject && p.title.toLowerCase().includes(q));
            if (shown.length === 0) {
                studentPapersList.innerHTML = `
                    <div class="rounded-panel border border-dashed border-line-strong p-8">
                        <p class="text-base">No papers found</p>
                        <p class="mt-1 text-xs text-muted">No ${this.esc(userGrade)} papers match${q ? ' your search' : ' this subject yet'}.</p>
                    </div>
                `;
                return;
            }
            const now = Date.now();
            studentPapersList.innerHTML = shown.map(paper => {
                const locked = attempted.has(paper.id) && !approved.has(paper.id);
                const retake = attempted.has(paper.id) && approved.has(paper.id);
                const notYet = paper.opensAt && new Date(paper.opensAt) > now;
                const closed = paper.closesAt && new Date(paper.closesAt) <= now;
                const minutes = paper.timeLimitMinutes || paper.questionCount * 3;
                const openNote = notYet ? `Opens ${this.when(paper.opensAt)}` : closed ? 'Closed' : paper.closesAt ? `Closes ${this.when(paper.closesAt)}` : '';
                // Labels sit on a line of their own, so the facts line never breaks around a chip.
                const chips = [
                    paper.language === 'hi' ? '<span class="pill" lang="hi">हिंदी</span>' : '',
                    paper.practice ? '<span class="pill pill-accent">Practice</span>' : '',
                    retake ? '<span class="pill pill-ok">Retake approved</span>' : '',
                ].join('');
                const note = locked ? 'Your teacher must approve another attempt.' : openNote;
                return `
                <div class="rule-row flex flex-col gap-4 py-5 sm:flex-row sm:items-center sm:justify-between sm:gap-6">
                    <div class="min-w-0">
                        <p class="text-lg leading-snug"${this.langAttr(paper.title)}>${this.esc(paper.title)}</p>
                        <p class="mt-1 text-sm text-muted">${this.esc(paper.gradeLevel)} · ${paper.questionCount} ${paper.questionCount === 1 ? 'question' : 'questions'} · ${minutes} min</p>
                        ${chips ? `<div class="mt-2 flex flex-wrap gap-2">${chips}</div>` : ''}
                        ${note ? `<p class="mt-2 text-xs text-muted">${this.esc(note)}</p>` : ''}
                    </div>
                    ${locked
                        ? '<button type="button" disabled class="btn btn-outline btn-sm shrink-0 max-sm:w-full sm:min-w-36">Attempted</button>'
                        : notYet || closed
                        ? `<button type="button" disabled class="btn btn-outline btn-sm shrink-0 max-sm:w-full sm:min-w-36">${notYet ? 'Not open yet' : 'Closed'}</button>`
                        : `<button type="button" data-start-paper="${this.esc(paper.id)}" class="btn ${paper.practice ? 'btn-outline' : 'btn-primary'} btn-sm shrink-0 max-sm:w-full sm:min-w-36">${paper.practice ? 'Practise' : retake ? 'Retake exam' : 'Start exam'}</button>`}
                </div>`;
            }).join('');
        };
        if (studentPapersList && subjectSel && searchEl) {
            const keep = subjectSel.value;
            subjectSel.innerHTML = '<option value="">Choose a subject</option>' + window.dataStore.getSubjects().map(s => `<option value="${s.id}">${this.esc(s.name)}</option>`).join('');
            subjectSel.value = keep;
            subjectSel.onchange = () => { searchEl.value = ''; renderPapers(); };
            searchEl.oninput = renderPapers;
            renderPapers();
        }

        if (widgetSelect) {
            widgetSelect.innerHTML = `<option value="">-- Choose Test Paper --</option>` + gradePapers.map(p => `
                <option value="${this.esc(p.id)}">${this.esc(p.title)} (${this.esc(p.gradeLevel)})</option>
            `).join('');
        }

        await historyDone;

    }

    toggleStudentDashboard(force) {
        const panel = document.getElementById('studentDashboard');
        const toggle = document.getElementById('studentDashboardToggle');
        if (!panel || !toggle) return;
        const open = typeof force === 'boolean' ? force : panel.classList.contains('hidden');
        panel.classList.toggle('hidden', !open);
        toggle.setAttribute('aria-expanded', String(open));
        toggle.textContent = open ? 'Hide dashboard' : 'Dashboard';
        if (open && window.Motion && !this.prefersReducedMotion()) {
            window.Motion.animate(
                panel,
                { clipPath: ['inset(0 0 100% 0)', 'inset(0 0 0% 0)'], opacity: [0, 1], y: [-12, 0] },
                { duration: 0.7, ease: [0.22, 1, 0.36, 1] }
            );
        }
    }

    // Accuracy -> red / amber / green, interpolated between the dashboard tokens.
    scoreColor(pct) {
        const BAD = [209, 36, 47], MID = [154, 103, 0], GOOD = [26, 127, 55];
        const p = Math.min(100, Math.max(0, pct));
        const [from, to, t] = p <= 50 ? [BAD, MID, p / 50] : [MID, GOOD, (p - 50) / 50];
        return `rgb(${from.map((c, k) => Math.round(c + (to[k] - c) * t)).join(',')})`;
    }

    studentInsight(results, avg, topics) {
        const chrono = [...results].reverse().map(r => Number(r.score) || 0);
        const parts = [`You are averaging ${avg}% across ${results.length} ${results.length === 1 ? 'exam' : 'exams'}.`];
        if (chrono.length >= 2) {
            const delta = chrono[chrono.length - 1] - chrono[0];
            parts.push(delta === 0 ? 'Your latest score matches your first.'
                : `Your latest score is ${Math.abs(delta)} points ${delta > 0 ? 'above' : 'below'} your first.`);
        }
        if (topics.length) parts.push(`Spend your next practice on ${topics[0][0]}.`);
        return parts.join(' ');
    }

    trendChartSvg(results) {
        const pts = [...results].reverse().slice(-10);
        const W = 480, H = 170, L = 34, R = 14, T = 14, B = 28;
        const x = i => pts.length === 1 ? (L + W - R) / 2 : L + (i * (W - L - R)) / (pts.length - 1);
        const y = s => T + (1 - s / 100) * (H - T - B);
        const grid = [0, 25, 50, 75, 100].map(v => `<line x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}" stroke="#D0D7DE" stroke-width="${v === 0 ? 1.2 : 0.6}"/><text x="${L - 6}" y="${y(v) + 3}" text-anchor="end" class="dash-axis">${v}</text>`).join('');
        const pass = `<line x1="${L}" x2="${W - R}" y1="${y(60)}" y2="${y(60)}" stroke="#1A7F37" stroke-width="1" stroke-dasharray="4 4"/><text x="${W - R}" y="${y(60) - 4}" text-anchor="end" class="dash-axis" fill="#1A7F37">pass 60</text>`;
        const line = pts.map((r, i) => `${i ? 'L' : 'M'}${x(i)},${y(Number(r.score) || 0)}`).join(' ');
        const dots = pts.map((r, i) => {
            const s = Number(r.score) || 0;
            return `<circle cx="${x(i)}" cy="${y(s)}" r="4.5" fill="#fff" stroke="${this.scoreColor(s)}" stroke-width="2.5"><title>${this.esc(r.testTitle)}: ${s}%</title></circle><text x="${x(i)}" y="${H - 8}" text-anchor="middle" class="dash-axis">${i + 1}</text>`;
        }).join('');
        return `<svg viewBox="0 0 ${W} ${H}" class="w-full" role="img" aria-label="Score trend across your last ${pts.length} exams">${grid}${pass}${pts.length > 1 ? `<path d="${line}" fill="none" stroke="#1F2328" stroke-width="1.8" stroke-linejoin="round" class="dash-line"/>` : ''}${dots}</svg>`;
    }

    renderStudentDashboard(results, bodyId = 'studentDashboardBody') {
        const body = document.getElementById(bodyId);
        if (!body) return;
        if (results.length === 0) {
            body.innerHTML = `<p class="text-sm text-muted">${bodyId === 'studentDashboardBody' ? 'Take your first oral exam and your performance will appear here.' : 'This student has not taken an exam yet.'}</p>`;
            return;
        }
        const scores = results.map(r => Number(r.score) || 0);
        const avg = Math.round(scores.reduce((t, s) => t + s, 0) / scores.length);
        const best = Math.max(...scores);
        const passed = scores.filter(s => s >= 60).length;
        const sum = key => results.reduce((t, r) => t + (Number(r[key]) || 0), 0);
        const correct = sum('correctCount'), partial = sum('partialCount'), wrong = sum('wrongCount');
        const answered = Math.max(correct + partial + wrong, 1);
        const pct = n => (n / answered) * 100;

        const topicCounts = {};
        results.forEach(r => (r.strugglingTopics || []).forEach(t => { topicCounts[t] = (topicCounts[t] || 0) + 1; }));
        const topics = Object.entries(topicCounts).sort((a, b) => b[1] - a[1]);

        const words = this.studentInsight(results, avg, topics).split(' ');
        const step = Math.min(0.14, 1.4 / words.length);
        const insight = words.map((w, i) => `<span class="insight-word" style="animation-delay:${(i * step).toFixed(2)}s">${this.esc(w)}</span>`).join(' ');

        const stat = (label, value, color) => `<div class="dash-card"><p class="eyebrow mb-2">${label}</p><p class="dash-stat" ${color ? `style="color:${color}"` : ''}>${value}</p></div>`;
        const chip = s => `<span class="dash-chip" style="background:color-mix(in srgb, ${this.scoreColor(s)} 14%, #fff);color:${this.scoreColor(s)}">${this.esc(s)}%</span>`;

        body.innerHTML = `
            <div class="grid grid-cols-2 gap-4 sm:grid-cols-4">
                ${stat('Exams taken', results.length)}
                ${stat('Average', this.esc(avg) + '%', this.scoreColor(avg))}
                ${stat('Best score', this.esc(best) + '%', this.scoreColor(best))}
                ${stat('Passed', `${passed}/${results.length}`)}
            </div>

            <div class="dash-card mt-4">
                <h4 class="eyebrow mb-3">Prognosis</h4>
                <p class="dash-insight">${insight}</p>
            </div>

            <div class="mt-4 grid gap-4 md:grid-cols-2">
                <div class="dash-card">
                    <h4 class="eyebrow mb-3">Score trend</h4>
                    ${this.trendChartSvg(results)}
                </div>
                <div class="dash-card">
                    <h4 class="eyebrow mb-3">Answers overall</h4>
                    <div class="dash-bar" role="img" aria-label="${correct} correct, ${partial} partial, ${wrong} wrong">
                        <span style="width:${pct(correct)}%;background:#1A7F37"></span>
                        <span style="width:${pct(partial)}%;background:#9A6700"></span>
                        <span style="width:${pct(wrong)}%;background:#D1242F"></span>
                    </div>
                    <dl class="mt-4 grid grid-cols-3 gap-3 text-sm">
                        <div><dt class="eyebrow">Correct</dt><dd class="dash-stat-sm" style="color:#1A7F37">${correct}</dd></div>
                        <div><dt class="eyebrow">Partial</dt><dd class="dash-stat-sm" style="color:#9A6700">${partial}</dd></div>
                        <div><dt class="eyebrow">Wrong</dt><dd class="dash-stat-sm" style="color:#D1242F">${wrong}</dd></div>
                    </dl>
                    <h4 class="eyebrow mb-3 mt-6">Fix these first</h4>
                    ${topics.length
                        ? `<div class="flex flex-wrap gap-2">${topics.slice(0, 5).map(([t, n]) => `<span class="dash-chip" style="background:#FFEBE9;color:#D1242F">${this.esc(t)} · ${n}</span>`).join('')}</div>`
                        : `<p class="text-sm text-muted">No weak topics flagged so far.</p>`}
                </div>
            </div>

            <details class="dash-card mt-4">
                <summary class="eyebrow cursor-pointer">Exam breakdown</summary>
                <div class="mt-3 overflow-x-auto">
                    <table class="w-full text-sm">
                        <thead><tr class="eyebrow text-left"><th class="py-2 pr-4">Paper</th><th class="py-2 pr-4">Date</th><th class="py-2 pr-4">Right / Part / Wrong</th><th class="py-2 text-right">Score</th></tr></thead>
                        <tbody>${results.map(r => `<tr class="rule-row"><td class="py-2 pr-4">${this.esc(r.testTitle)}</td><td class="num py-2 pr-4 text-muted">${this.esc(this.when(r.date))}</td><td class="num py-2 pr-4 text-muted">${this.esc(r.correctCount)} / ${this.esc(r.partialCount)} / ${this.esc(r.wrongCount)}</td><td class="py-2 text-right">${chip(Number(r.score) || 0)}</td></tr>`).join('')}</tbody>
                    </table>
                </div>
            </details>`;
    }

    toggleProfileSettings(open) {
        const panel = document.getElementById('studentPasswordPanel');
        const show = open ?? panel.classList.contains('hidden');
        panel.classList.toggle('hidden', !show);
        document.getElementById('profileSettingsToggle').setAttribute('aria-expanded', show);
    }

    showAvatar(src) {
        for (const id of ['displayStudentAvatar', 'profileAvatarPreview']) {
            const img = document.getElementById(id);
            if (src) img.src = src; else img.removeAttribute('src');
            img.classList.toggle('hidden', !src);
        }
    }

    // Centre-crops to a 160px square JPEG so the stored picture stays a few KB.
    async uploadAvatar(file) {
        if (!file) return;
        try {
            const bitmap = await createImageBitmap(file);
            const canvas = document.createElement('canvas');
            canvas.width = canvas.height = 160;
            const side = Math.min(bitmap.width, bitmap.height);
            canvas.getContext('2d').drawImage(bitmap, (bitmap.width - side) / 2, (bitmap.height - side) / 2, side, side, 0, 0, 160, 160);
            await this.saveAvatar(canvas.toDataURL('image/jpeg', 0.85));
        } catch (err) {
            alert('Could not read that picture. Please choose a PNG, JPEG or WebP image.');
        }
        document.getElementById('avatarFile').value = '';
    }

    async saveAvatar(avatar) {
        try {
            const user = await window.dataStore.setAvatar(avatar);
            window.authManager.session.avatar = user.avatar;
            this.showAvatar(user.avatar);
        } catch (err) {
            alert(err.message || 'Could not save your picture.');
        }
    }

    async renderStudentHistory() {
        const mustChange = !!window.authManager.getCurrentUser()?.mustChangePassword;
        document.getElementById('mustChangeNotice').classList.toggle('hidden', !mustChange);
        if (mustChange) this.toggleProfileSettings(true);
        const results = await window.dataStore.getResultsForStudent();
        this.renderStudentDashboard(results);
        const container = document.getElementById('studentPastResultsList');

        if (container) {
            if (results.length === 0) {
                container.innerHTML = `<p class="rule-row py-5 text-sm text-muted">No oral exams taken yet.</p>`;
            } else {
                container.innerHTML = results.map(r => `
                    <div class="rule-row py-4">
                        <div class="flex items-start justify-between gap-4">
                            <div class="min-w-0">
                                <p>${this.esc(r.testTitle)}</p>
                                <p class="num mt-0.5 text-xs text-muted">${this.esc(this.when(r.date))}</p>
                                <button type="button" data-review-result="${this.esc(r.id)}" class="btn btn-outline btn-sm mt-2" aria-expanded="false">Review answers</button>
                            </div>
                            <div class="shrink-0 text-right">
                                <p class="num text-xl ${r.score >= 60 ? 'text-ok' : 'text-muted'}">${this.esc(r.score)}%</p>
                                <p class="eyebrow">${this.esc(r.status)}</p>
                            </div>
                        </div>
                        <div id="review-${this.esc(r.id)}" class="hidden"></div>
                    </div>
                `).join('');
            }
        }
    }

    // --- FULL-SCREEN NOAH EXAM KIOSK ---
    // Each question moves through these phases:
    //   asking      NOAH reads the question aloud (Next is disabled)
    //   answering   a fixed 60s window: the mic stays open across pauses and
    //               the student can speak, type, or press Next question
    //   grading     the answer goes to the server; NOAH reads the verdict
    //   submitting  Submit test was pressed: unanswered questions are graded blank
    // examSession.token changes whenever the exam moves on (or ends), so any
    // timer or speech callback left over from an earlier step can tell it is stale.

    static get ANSWER_WINDOW_MS() { return 60000; }

    newExamSession(overrides = {}) {
        return {
            active: false,
            phase: 'idle',
            token: 0,
            studentName: '',
            studentId: '',
            gradeLevel: '',
            selectedPaper: null,
            attemptId: null,
            currentQuestionIndex: 0,
            graded: new Set(),
            spoken: '',
            pendingAnswer: '',
            micProblems: 0,
            answerEndsAt: 0,
            tickId: null,
            fullscreenRequired: false,
            ...overrides
        };
    }

    // Must be called synchronously from the click that starts the exam —
    // browsers only allow full screen from a user gesture.
    requestExamFullscreen() {
        const el = document.documentElement;
        const request = el.requestFullscreen || el.webkitRequestFullscreen;
        if (!request) return Promise.resolve(false);
        try {
            return Promise.resolve(request.call(el)).then(() => true, () => false);
        } catch (e) {
            return Promise.resolve(false);
        }
    }

    leaveExamFullscreen() {
        const exit = document.exitFullscreen || document.webkitExitFullscreen;
        if ((document.fullscreenElement || document.webkitFullscreenElement) && exit) {
            try { Promise.resolve(exit.call(document)).catch(() => {}); } catch (e) { /* already out */ }
        }
    }

    showFullscreenGate(show) {
        document.getElementById('kioskFullscreenGate').classList.toggle('hidden', !show);
        if (show) document.getElementById('kioskReturnFullscreenBtn').focus();
    }

    async launchFullKioskExam(paperId) {
        // First thing, before any await, so it still counts as the click's gesture.
        const fullscreenPromise = this.requestExamFullscreen();

        let paper, attempt;
        try {
            paper = await window.dataStore.getTestPaperById(paperId);
            attempt = await window.dataStore.startAttempt(paperId);
            // Question text only arrives once the sitting has started.
            paper = { ...paper, questions: attempt.questions };
            if (window.voiceEngine) {
                window.voiceEngine.setLanguage(paper.language === 'hi' ? 'hi-IN' : 'en-US');
                // A neural voice (if switched on) is slower to make than to play: start on every question now.
                window.voiceEngine.prepare(paper.questions.map(q => q.text));
            }
        } catch (err) {
            this.leaveExamFullscreen();
            alert(err.message || 'Could not start this exam. Please try again.');
            return;
        }
        const gotFullscreen = await fullscreenPromise;

        const currentUser = window.authManager.getCurrentUser();
        this.examSession = this.newExamSession({
            active: true,
            phase: 'asking',
            studentName: currentUser.studentName || 'Student',
            studentId: currentUser.studentId || '—',
            gradeLevel: currentUser.gradeLevel || 'Class 5',
            selectedPaper: paper,
            attemptId: attempt.attemptId,
            examEndsAt: Date.now() + attempt.secondsLeft * 1000,
            fullscreenRequired: gotFullscreen
        });

        document.getElementById('noahFullScreenKiosk').classList.remove('hidden');
        if (window.audioVisualizer) {
            window.audioVisualizer.moveToContainer('fullKioskParticleContainer');
        }
        // So screen readers pronounce Hindi as Hindi and the browser picks a Devanagari font.
        const lang = paper.language === 'hi' ? 'hi' : 'en';
        ['kioskQuestionText', 'kioskTranscriptBox', 'kioskTextInput', 'kioskFeedbackAlert'].forEach(id => { document.getElementById(id).lang = lang; });
        if (window.voiceEngine) {
            const session = this.examSession;
            window.voiceEngine.onMissingVoice = () => {
                if (session.noHindiVoiceShown || session !== this.examSession) return;
                session.noHindiVoiceShown = true;
                this.showKioskDialog(
                    'No Hindi voice in this browser',
                    'NOAH cannot read Hindi aloud here, so read each question on screen. You can still answer by speaking or typing. (Microsoft Edge and Android phones usually have a Hindi voice.)',
                    [{ label: 'OK', primary: true, onClick: () => this.hideKioskDialog() }]
                );
            };
        }

        this.deliverKioskQuestion();
    }

    clearAnswerTimers() {
        const s = this.examSession;
        if (s.tickId) {
            clearInterval(s.tickId);
            s.tickId = null;
        }
    }

    formatClock(ms) {
        const total = Math.ceil(ms / 1000);
        return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
    }

    setTimerDisplay(remainingMs) {
        const timer = document.getElementById('kioskTimer');
        const bar = document.getElementById('kioskTimerBar');
        const low = remainingMs <= 10000 && remainingMs < AppController.ANSWER_WINDOW_MS;
        timer.innerText = this.formatClock(remainingMs);
        timer.classList.toggle('text-accent', low);
        timer.classList.toggle('text-muted', !low);
        bar.classList.toggle('bg-accent', low);
        bar.classList.toggle('bg-ink', !low);
        bar.style.transform = `scaleX(${Math.max(0, Math.min(1, remainingMs / AppController.ANSWER_WINDOW_MS))})`;
    }

    setMicNotice(text, showRetry = false) {
        const notice = document.getElementById('kioskMicNotice');
        notice.classList.toggle('hidden', !text);
        document.getElementById('kioskMicNoticeText').innerText = text || '';
        document.getElementById('kioskMicSpeakBtn').classList.toggle('hidden', !showRetry);
    }

    setAnswerControls({ next, typing }) {
        document.getElementById('kioskNextBtn').disabled = !next;
        document.getElementById('kioskTextInput').disabled = !typing;
    }

    deliverKioskQuestion() {
        const s = this.examSession;
        const paper = s.selectedPaper;
        const qIndex = s.currentQuestionIndex;
        const question = paper.questions[qIndex];
        const token = ++s.token;
        const isLast = qIndex + 1 === paper.questions.length;

        s.phase = 'asking';
        s.followUp = null;
        s.spoken = '';
        s.pendingAnswer = '';
        s.micProblems = 0;
        this.clearAnswerTimers();

        document.getElementById('kioskPaperTitle').innerText = paper.practice ? `${paper.title} · practice` : paper.title;
        const minutesLeft = Math.max(1, Math.ceil((s.examEndsAt - Date.now()) / 60000));
        document.getElementById('kioskQuestionCounter').innerText = `Question ${qIndex + 1} of ${paper.questions.length} · ${minutesLeft} min left`;
        const pct = (qIndex + 1) / paper.questions.length;
        // Animates via transform (compositor-only) instead of width, which
        // would trigger layout/paint on every frame alongside the particle canvas.
        this.motionAnimate(document.getElementById('kioskProgressBar'), { scaleX: pct }, { duration: 0.4, ease: 'easeOut' });

        document.getElementById('kioskQuestionText').innerText = question.text;
        document.getElementById('kioskTranscriptBox').innerText = 'NOAH is asking...';
        document.getElementById('kioskFeedbackAlert').classList.add('hidden');
        document.getElementById('kioskTextInput').value = '';
        document.getElementById('kioskNextBtn').innerText = isLast ? 'Finish test' : 'Next question';
        this.setMicNotice('');
        this.setTimerDisplay(AppController.ANSWER_WINDOW_MS);
        this.setAnswerControls({ next: false, typing: false });

        const voice = window.voiceEngine;
        const begin = () => setTimeout(() => this.startAnswerWindow(token), 400);
        if (!voice) {
            begin();
            return;
        }

        const askQuestion = () => voice.speak(question.text, begin);
        // Said once, before the first question, on browsers with no
        // SpeechRecognition (Safari, Firefox) so the student knows to type.
        if (qIndex === 0 && !voice.recognition) {
            voice.speak(
                "This browser can't hear you, so please type each answer in the box below.",
                askQuestion
            );
        } else {
            askQuestion();
        }
    }

    startAnswerWindow(token) {
        const s = this.examSession;
        if (!s.active || token !== s.token || s.phase !== 'asking') return;

        s.phase = 'answering';
        s.answerEndsAt = Date.now() + AppController.ANSWER_WINDOW_MS;
        this.setAnswerControls({ next: true, typing: true });
        this.setTimerDisplay(AppController.ANSWER_WINDOW_MS);

        s.tickId = setInterval(() => {
            if (!s.active || token !== s.token || s.phase !== 'answering') return;
            const remaining = s.answerEndsAt - Date.now();
            this.setTimerDisplay(Math.max(0, remaining));
            if (remaining <= 0) this.endAnswerWindow('timeout');
        }, 250);

        if (window.voiceEngine && window.voiceEngine.recognition) {
            this.startMic(token);
        } else {
            document.getElementById('kioskTranscriptBox').innerText = 'Type your answer below.';
            this.setMicNotice('Voice input is not supported in this browser. Type your answer in the box below.');
            document.getElementById('kioskTextInput').focus();
        }
    }

    startMic(token) {
        const s = this.examSession;
        const box = document.getElementById('kioskTranscriptBox');
        this.setMicNotice('');
        box.innerText = 'Listening... speak your answer now.';

        window.voiceEngine.startCapture({
            onInterim: (text) => {
                if (token !== s.token) return;
                s.spoken = text;
                box.innerText = text || 'Listening... speak your answer now.';
            },
            onProblem: (kind, message) => {
                if (token !== s.token) return;
                s.micProblems++;
                if (kind === 'network') return;
                this.setMicNotice(message, true);
            }
        });
    }

    // Ends the current answer window — because the 60s ran out or the student
    // pressed Next — then sends whatever they said or typed for grading.
    async endAnswerWindow() {
        const s = this.examSession;
        if (!s.active || s.phase !== 'answering') return;
        s.phase = 'grading';
        const token = s.token;
        this.clearAnswerTimers();
        this.setAnswerControls({ next: false, typing: false });
        this.setMicNotice('');

        const voice = window.voiceEngine;
        const heard = voice ? await voice.finishCapture() : '';
        const confidence = voice ? voice.captureConfidence() : null;
        if (!s.active || token !== s.token) return;

        // Typed text is a deliberate edit, so it wins over the live transcript.
        const typed = document.getElementById('kioskTextInput').value.trim();
        // Typed text has no recogniser confidence to report.
        this.gradeKioskAnswer(token, typed || (heard || s.spoken || '').trim(), typed ? null : confidence);
    }

    // The 2.5s "evaluating" pause is deliberate UX pacing, not processing time.
    gradeKioskAnswer(token, transcript, sttConfidence = null) {
        const s = this.examSession;
        const qIndex = s.currentQuestionIndex;
        s.pendingAnswer = transcript;

        const transcriptBox = document.getElementById('kioskTranscriptBox');
        transcriptBox.innerHTML = `<span class="mb-2 flex items-center gap-2 text-xs text-muted"><span class="spinner" aria-hidden="true"></span>Marking your answer…</span><span class="text-ink">${this.esc(transcript) || '<span class="text-muted">No answer given</span>'}</span>`;
        // The window is closed: the clock and its bar stand empty rather than frozen mid-count.
        document.getElementById('kioskTimer').innerText = '';
        document.getElementById('kioskTimerBar').style.transform = 'scaleX(0)';

        if (window.audioVisualizer) {
            window.audioVisualizer.setMode('listening');
        }

        setTimeout(async () => {
            if (!s.active || token !== s.token) return;
            let gradeResult;
            if (s.followUp) {
                // The reply to NOAH's follow-up. The first grade is already saved, so
                // an empty reply or a failed call just moves on with that grade.
                try {
                    gradeResult = transcript ? await window.dataStore.answerFollowUp(s.attemptId, qIndex, transcript, sttConfidence) : null;
                } catch (err) {
                    if (!s.active || token !== s.token) return;
                    if (err.status === 410) {
                        alert(err.message);
                        await this.finishKioskExamSession();
                        return;
                    }
                    gradeResult = null;
                }
                if (!s.active || token !== s.token) return;
                if (!gradeResult) {
                    this.advanceKioskQuestion(token);
                    return;
                }
            } else try {
                gradeResult = await window.dataStore.gradeAnswer(s.attemptId, qIndex, transcript, s.micProblems, sttConfidence);
            } catch (err) {
                if (!s.active || token !== s.token) return;
                // Nothing is graded locally: if the server never recorded this
                // answer it can't be skipped or scored here.
                if (err.status === 409) {
                    // The server already has this answer (an earlier response was lost).
                    s.graded.add(qIndex);
                    this.advanceKioskQuestion(token);
                } else if (err.status === 410) {
                    // Out of time: the server marks what was answered.
                    alert(err.message);
                    await this.finishKioskExamSession();
                } else if (err.status === 401 || err.status === 403 || err.status === 404) {
                    this.closeKioskOverlay();
                    alert(err.message || 'Your exam session is no longer valid. Please log in and start again.');
                } else if (err.status === 429) {
                    // Rate limited: wait out the limit instead of re-asking straight away.
                    const wait = Math.min(Math.max(err.retryAfter || 10, 3), 60);
                    transcriptBox.innerText = `${err.message} I'll ask this question again in a moment.`;
                    setTimeout(() => {
                        if (s.active && token === s.token) this.deliverKioskQuestion();
                    }, wait * 1000);
                } else {
                    const msg = "Sorry, I couldn't mark that one just now. Please answer this question again.";
                    transcriptBox.innerText = msg;
                    const askAgain = () => setTimeout(() => this.deliverKioskQuestion(), 800);
                    if (window.voiceEngine) window.voiceEngine.speak(msg, askAgain); else askAgain();
                }
                return;
            }
            if (!s.active || token !== s.token) return;
            s.graded.add(qIndex);
            // Partly right, and the server offered one more question: ask it before
            // any verdict, since the reply can still raise the grade.
            if (gradeResult.followUp && !s.followUp) {
                this.askFollowUp(gradeResult.followUp);
                return;
            }

            // Marked: the working line goes, the student's own words stay above the verdict.
            transcriptBox.innerHTML = `<span class="text-ink">${this.esc(transcript) || '<span class="text-muted">No answer given</span>'}</span>`;
            const feedbackAlert = document.getElementById('kioskFeedbackAlert');
            feedbackAlert.classList.remove('hidden');
            const tone = gradeResult.status === 'correct'
                ? { box: 'border-ok/30 bg-ok-wash', badge: 'pill pill-ok' }
                : gradeResult.status === 'partially_correct'
                    ? { box: 'border-accent/30 bg-accent-wash', badge: 'pill pill-accent' }
                    : { box: 'border-line bg-sunken', badge: 'pill' };
            feedbackAlert.className = `mt-4 rounded-xl border p-4 ${tone.box}`;
            feedbackAlert.innerHTML = `
                <p class="mb-2 flex flex-wrap items-center gap-2">
                    <span class="eyebrow">NOAH verdict</span>
                    <span class="${tone.badge}">${this.esc(gradeResult.status.replace('_', ' '))} · +${this.esc(gradeResult.score)} pts</span>
                </p>
                <p class="text-sm text-ink">${this.esc(gradeResult.feedback)}</p>
            `;

            if (window.voiceEngine) {
                window.voiceEngine.speak(gradeResult.feedback, () => {
                    setTimeout(() => this.advanceKioskQuestion(token), 1500);
                });
            } else {
                setTimeout(() => this.advanceKioskQuestion(token), 2500);
            }
        }, 2500);
    }

    askFollowUp(text) {
        const s = this.examSession;
        const token = ++s.token;
        s.phase = 'asking';
        s.followUp = text;
        s.spoken = '';
        s.pendingAnswer = '';
        s.micProblems = 0;
        this.clearAnswerTimers();

        const paper = s.selectedPaper;
        document.getElementById('kioskQuestionCounter').innerText = `Question ${s.currentQuestionIndex + 1} of ${paper.questions.length} · follow-up`;
        document.getElementById('kioskQuestionText').innerText = text;
        document.getElementById('kioskTranscriptBox').innerText = 'NOAH has a follow-up question...';
        document.getElementById('kioskFeedbackAlert').classList.add('hidden');
        document.getElementById('kioskTextInput').value = '';
        this.setMicNotice('');
        this.setTimerDisplay(AppController.ANSWER_WINDOW_MS);
        this.setAnswerControls({ next: false, typing: false });

        const begin = () => setTimeout(() => this.startAnswerWindow(token), 400);
        if (window.voiceEngine) window.voiceEngine.speak(text, begin); else begin();
    }

    advanceKioskQuestion(token) {
        const s = this.examSession;
        if (!s.active || token !== s.token) return;
        const paper = s.selectedPaper;
        if (s.currentQuestionIndex + 1 < paper.questions.length) {
            s.currentQuestionIndex++;
            this.deliverKioskQuestion();
        } else {
            this.finishKioskExamSession();
        }
    }

    // A small dialog inside the exam screen (native confirm()/alert() can knock
    // the browser out of full screen). Buttons: [{ label, primary, onClick }].
    showKioskDialog(heading, text, buttons) {
        document.getElementById('kioskConfirmHeading').innerText = heading;
        document.getElementById('kioskConfirmText').innerText = text;
        const row = document.getElementById('kioskConfirmButtons');
        row.innerHTML = '';
        buttons.forEach(({ label, primary, onClick }) => {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = `btn ${primary ? 'btn-primary' : 'btn-outline'}`;
            btn.innerText = label;
            btn.addEventListener('click', onClick);
            row.appendChild(btn);
        });
        document.getElementById('kioskSubmitConfirm').classList.remove('hidden');
        const first = row.querySelector('button');
        if (first) first.focus();
    }

    hideKioskDialog() {
        document.getElementById('kioskSubmitConfirm').classList.add('hidden');
    }

    confirmSubmitTest() {
        const s = this.examSession;
        if (!s.active || s.phase === 'submitting' || s.phase === 'finishing') return;
        this.showKioskDialog(
            'Submit your test?',
            'Questions you have not answered will be marked incorrect. You cannot change your answers afterwards.',
            [
                { label: 'Keep answering', onClick: () => this.hideKioskDialog() },
                { label: 'Submit test', primary: true, onClick: () => this.submitTestEarly() }
            ]
        );
    }

    // Submit test: send the current answer, mark every question that has no
    // grade yet as blank (so the server sees a complete attempt), then finish.
    async submitTestEarly() {
        const s = this.examSession;
        if (!s.active || s.phase === 'submitting' || s.phase === 'finishing') return;
        const prevPhase = s.phase;
        s.phase = 'submitting';
        s.token++;
        this.clearAnswerTimers();
        this.showKioskDialog('Submitting your test...', 'Marking your answers. Please wait.', []);

        const voice = window.voiceEngine;
        if (prevPhase === 'answering') {
            const heard = voice ? await voice.finishCapture() : '';
            const typed = document.getElementById('kioskTextInput').value.trim();
            s.pendingAnswer = typed || (heard || s.spoken || '').trim();
        } else if (voice) {
            voice.cancelCapture();
            voice.stopSpeaking();
        }

        const paper = s.selectedPaper;
        if (s.followUp && s.pendingAnswer) {
            // The question itself is graded; this reply can only raise it.
            try {
                await window.dataStore.answerFollowUp(s.attemptId, s.currentQuestionIndex, s.pendingAnswer);
            } catch (err) { /* the first grade stands */ }
        }
        for (let i = 0; i < paper.questions.length; i++) {
            if (s.graded.has(i)) continue;
            const text = i === s.currentQuestionIndex ? s.pendingAnswer : '';
            try {
                await window.dataStore.gradeAnswer(s.attemptId, i, text, i === s.currentQuestionIndex ? s.micProblems : 0);
                s.graded.add(i);
            } catch (err) {
                if (err.status === 409) {
                    s.graded.add(i);
                    continue;
                }
                if (err.status === 410) break; // out of time: finishing marks the rest zero
                s.phase = 'submit-failed';
                this.showKioskDialog(
                    'Could not submit yet',
                    err.message || 'Check your connection and try again. Your answers are kept.',
                    [{ label: 'Try again', primary: true, onClick: () => this.submitTestEarly() }]
                );
                return;
            }
        }
        await this.finishKioskExamSession();
    }

    // Tears the exam screen down: back to the landing canvas, mic and voice
    // off, out of full screen.
    closeKioskOverlay() {
        const s = this.examSession;
        s.active = false;
        s.fullscreenRequired = false;
        s.token++;
        this.clearAnswerTimers();

        document.getElementById('noahFullScreenKiosk').classList.add('hidden');
        if (window.voiceEngine) {
            window.voiceEngine.forgetPrepared();
            window.voiceEngine.setLanguage('en-US');
        }
        this.hideKioskDialog();
        this.showFullscreenGate(false);
        if (window.voiceEngine) {
            window.voiceEngine.stopListening();
            window.voiceEngine.stopSpeaking();
        }
        this.leaveExamFullscreen();
    }

    async finishKioskExamSession() {
        const s = this.examSession;
        s.phase = 'finishing';
        s.token++;
        this.clearAnswerTimers();
        if (window.voiceEngine) window.voiceEngine.cancelCapture();

        // The score, counts, topics and clarity note are all computed by the
        // server from the answers it graded — nothing here is self-reported.
        let resultRecord;
        try {
            resultRecord = await window.dataStore.finishAttempt(s.attemptId);
        } catch (err) {
            // Stay in the exam so the result isn't lost; every answer is already saved.
            this.showKioskDialog(
                'Could not save your result',
                err.message || 'Check your connection and try again. Your answers are saved.',
                [{ label: 'Try again', primary: true, onClick: () => this.finishKioskExamSession() }]
            );
            return;
        }

        this.closeKioskOverlay();

        await this.switchView('student-kiosk');
        document.getElementById('studentDetailStep').classList.add('hidden');
        document.getElementById('examResultStep').classList.remove('hidden');

        document.getElementById('resultStudentName').innerText = resultRecord.studentName;
        document.getElementById('resultPaperTitle').innerText = resultRecord.testTitle;
        document.getElementById('resultScoreDisplay').innerText = `${resultRecord.score}%`;
        document.getElementById('resultStatusBadge').innerText = resultRecord.practice ? 'Practice: not recorded' : resultRecord.status;
        document.getElementById('resultStatusBadge').className = `pill ${resultRecord.practice ? 'pill-accent' : resultRecord.status === 'Pass' ? 'pill-ok' : 'pill-bad'}`;

        document.getElementById('resultCorrectCount').innerText = resultRecord.correctCount;
        document.getElementById('resultPartialCount').innerText = resultRecord.partialCount;
        document.getElementById('resultWrongCount').innerText = resultRecord.wrongCount;

        const topicContainer = document.getElementById('resultStrugglingTopics');
        if (resultRecord.strugglingTopics.length > 0) {
            topicContainer.innerHTML = resultRecord.strugglingTopics.map(t => `<span class="pill">${this.esc(t)}</span>`).join('');
        } else {
            topicContainer.innerHTML = `<span class="text-sm text-ok">None. Strong mastery across every question.</span>`;
        }

        document.getElementById('resultPronunciationNote').innerText = resultRecord.pronunciationNote;

        if (window.voiceEngine) {
            window.voiceEngine.speak(resultRecord.practice
                ? `That's the end of your practice, ${resultRecord.studentName}. This score is just for you, so it isn't saved.`
                : `That's the end of the exam, ${resultRecord.studentName}. Well done for finishing. Your teacher can now see your result.`);
        }

        await this.renderSubjectAndPapers();
        await this.renderStaffDashboard();
    }

    bindExamEvents() {
        const papersList = document.getElementById('studentAssignedPapersList');
        if (papersList) {
            papersList.addEventListener('click', (e) => {
                const btn = e.target.closest('[data-start-paper]');
                if (btn) this.launchFullKioskExam(btn.dataset.startPaper);
            });
        }

        document.getElementById('kioskNextBtn').addEventListener('click', () => this.endAnswerWindow());
        document.getElementById('submitTestBtn').addEventListener('click', () => this.confirmSubmitTest());
        document.getElementById('kioskTextInput').addEventListener('keydown', (e) => {
            if (e.key === 'Enter') {
                e.preventDefault();
                this.endAnswerWindow();
            }
        });
        document.getElementById('kioskMicSpeakBtn').addEventListener('click', () => {
            const s = this.examSession;
            if (s.active && s.phase === 'answering' && window.voiceEngine && window.voiceEngine.recognition) {
                this.startMic(s.token);
            }
        });

        // Browsers always let the user press Esc to leave full screen, so it
        // can't be blocked — instead, leaving it mid-test covers the exam
        // with a gate until they go back in (the timer keeps running).
        const onFullscreenChange = () => {
            const inFullscreen = !!(document.fullscreenElement || document.webkitFullscreenElement);
            const s = this.examSession;
            const left = s.active && s.fullscreenRequired && !inFullscreen;
            this.showFullscreenGate(left);
            if (left) this.reportExamEvent('fullscreen_exit');
        };
        document.addEventListener('fullscreenchange', onFullscreenChange);
        document.addEventListener('webkitfullscreenchange', onFullscreenChange);
        document.getElementById('kioskReturnFullscreenBtn').addEventListener('click', () => this.requestExamFullscreen());

        // These only flag things for the teacher to weigh; none of them changes a score.
        document.addEventListener('visibilitychange', () => {
            if (document.hidden) this.reportExamEvent('tab_hidden');
        });
        document.getElementById('kioskTextInput').addEventListener('paste', () => this.reportExamEvent('paste'));

        // Refreshing or closing the tab mid-test would abandon the attempt.
        window.addEventListener('beforeunload', (e) => {
            if (this.examSession.active) {
                e.preventDefault();
                e.returnValue = '';
            }
        });
    }

    // --- Staff Admin Dashboard Rendering ---
    async renderStaffDashboard() {
        if (!window.authManager.isAdmin()) return;
        const [results, papers, students, audit] = await Promise.all([
            window.dataStore.getResults(),
            window.dataStore.getTestPapers(),
            window.dataStore.getStudents(),
            window.dataStore.getAudit()
        ]);
        this.renderActivity(audit);
        this.renderTeachers();
        this.renderAnalyticsPicker(papers.filter(p => !p.practice)); // practice scores are never recorded
        window.dataStore.getResultsTotal().then(({ total, shown }) => {
            const note = document.getElementById('resultsTruncatedNotice');
            note.textContent = `Showing the newest ${shown} of ${total} results. Export (CSV) has all of them.`;
            note.classList.toggle('hidden', total <= shown);
        }).catch(() => {});

        const totalTests = results.length;
        const avgScore = totalTests > 0 ? Math.round(results.reduce((acc, r) => acc + r.score, 0) / totalTests) : 0;
        const flaggedCount = results.filter(r => (r.pronunciationNote || '').includes('FLAGGED') || r.status === 'Needs Review').length;

        document.getElementById('kpiTotalTests').innerText = totalTests;
        document.getElementById('kpiAvgScore').innerText = `${avgScore}%`;
        document.getElementById('kpiFlaggedStudents').innerText = flaggedCount;
        document.getElementById('kpiActivePapers').innerText = papers.filter(p => p.active).length;

        this.toggleAdminStudentPage(false);
        this.adminResults = results;
        this.adminStudents = students;
        this.renderAdminClasses();

        const subjectsById = Object.fromEntries(window.dataStore.getSubjects().map(s => [s.id, s.name]));
        const papersTbody = document.getElementById('staffPapersTbody');
        if (papersTbody) {
            if (papers.length === 0) {
                papersTbody.innerHTML = `
                    <tr>
                        <td colspan="6" class="py-10 text-center text-sm text-muted">No test papers yet. Upload one above to get started.</td>
                    </tr>
                `;
            } else {
                papersTbody.innerHTML = papers.map(p => `
                    <tr class="border-b border-line transition hover:bg-sunken">
                        <td data-label="Title" class="py-4 pr-4"><span lang="${p.language === 'hi' ? 'hi' : 'en'}">${this.esc(p.title)}</span>${p.language === 'hi' ? ' <span class="pill">Hindi</span>' : ''}
                            <span class="block text-xs text-muted">${p.timeLimitMinutes || p.questions.length * 3} min${p.opensAt ? ` · opens ${this.esc(this.when(p.opensAt))}` : ''}${p.closesAt ? ` · closes ${this.esc(this.when(p.closesAt))}` : ''}</span></td>
                        <td data-label="Subject" class="py-4 pr-4 text-muted">${this.esc(subjectsById[p.subjectId] || '—')}</td>
                        <td data-label="Grade" class="py-4 pr-4 text-muted">${this.esc(p.gradeLevel)}</td>
                        <td data-label="Questions" class="num py-4 pr-4 text-muted">${p.questions.length}</td>
                        <td data-label="Status" class="py-4 pr-4"><span class="pill ${p.active ? 'pill-ok' : ''}">${p.active ? 'Active' : 'Inactive'}</span>${p.practice ? ' <span class="pill pill-accent">Practice</span>' : ''}</td>
                        <td data-label="" class="py-2 text-right"><button type="button" data-delete-paper="${this.esc(p.id)}" class="btn btn-danger btn-sm">Remove</button></td>
                    </tr>
                `).join('');
            }
        }

        const tbody = document.getElementById('staffResultsTbody');
        if (tbody) {
            if (results.length === 0) {
                tbody.innerHTML = `
                    <tr>
                        <td colspan="8" class="py-10 text-center text-sm text-muted">No student submissions yet.</td>
                    </tr>
                `;
            } else {
                tbody.innerHTML = results.map(r => {
                    const note = r.pronunciationNote || '';
                    return `
                    <tr class="border-b border-line transition hover:bg-sunken">
                        <td data-label="Student" class="whitespace-nowrap py-4 pr-4"><div>${this.esc(r.studentName)}<span class="block text-xs text-muted">${this.esc(r.studentId)} · ${this.esc(r.gradeLevel)}</span></div></td>
                        <td data-label="Test" class="min-w-40 py-4 pr-4"${this.langAttr(r.testTitle)}>${this.esc(r.testTitle)}</td>
                        <td data-label="Date" class="num whitespace-nowrap py-4 pr-4 text-muted">${this.esc(this.when(r.date))}</td>
                        <td data-label="Score" class="num py-4 pr-4 ${r.score >= 80 ? 'text-ok' : r.score >= 60 ? 'text-ink' : 'text-muted'}">${this.esc(r.score)}%</td>
                        <td data-label="Status" class="py-4 pr-4"><div class="flex flex-wrap gap-1"><span class="pill ${r.status === 'Pass' ? 'pill-ok' : 'pill-bad'}">${this.esc(r.status)}</span>${r.fallbackGraded ? '<span class="pill pill-accent">Check grading</span>' : ''}${r.integrityFlags ? `<span class="pill pill-accent">${this.esc(r.integrityFlags)} flag${r.integrityFlags === 1 ? '' : 's'}</span>` : ''}</div></td>
                        <td data-label="Weak topics" class="py-4 pr-4 text-xs text-muted">${this.esc(r.strugglingTopics.join(', ') || 'None')}</td>
                        <td data-label="Speech" class="whitespace-nowrap py-4 pr-4 text-sm ${note.includes('FLAGGED') ? 'text-bad' : 'text-muted'}" title="${this.esc(note)}">${this.esc(this.speechShort(note))}</td>
                        <td data-label="" class="py-2 text-right"><button type="button" data-review-result="${this.esc(r.id)}" class="btn btn-outline btn-sm" aria-expanded="false">Review</button></td>
                    </tr>
                    <tr id="review-${this.esc(r.id)}" class="hidden border-b border-line"><td colspan="8"></td></tr>`;
                }).join('');
            }
        }
    }

    // The submissions table shows the recogniser's verdict in two words; the full note is its tooltip.
    speechShort(note) {
        const pct = (note.match(/(\d+)%/) || [])[1];
        if (!note || note.startsWith('No spoken')) return 'Not measured';
        if (note.includes('FLAGGED')) return `Poor · ${pct}%`;
        if (note.includes('moderately')) return `Fair · ${pct}%`;
        return pct ? `Clear · ${pct}%` : note;
    }

    renderAnalyticsPicker(papers) {
        const select = document.getElementById('analyticsPaperSelect');
        const keep = select.value;
        select.innerHTML = papers.length
            ? papers.map(p => `<option value="${this.esc(p.id)}">${this.esc(p.title)} · ${this.esc(p.gradeLevel)}</option>`).join('')
            : '<option value="">No papers yet</option>';
        if (papers.some(p => p.id === keep)) select.value = keep;
        this.loadAnalytics(select.value);
    }

    async loadAnalytics(paperId) {
        const body = document.getElementById('analyticsBody');
        const topicsBody = document.getElementById('topicsBody');
        const paperName = document.getElementById('topicsPaperName');
        if (!paperId) {
            body.innerHTML = '<p class="text-sm text-muted">Upload a paper to see how students do on it.</p>';
            topicsBody.innerHTML = '<p class="text-sm text-muted">Upload a paper to see which topics students find hardest.</p>';
            paperName.textContent = '';
            return;
        }
        try {
            const data = await window.dataStore.getAnalytics(paperId);
            if (document.getElementById('analyticsPaperSelect').value !== paperId) return; // picked another meanwhile
            body.innerHTML = this.analyticsHtml(data);
            topicsBody.innerHTML = this.topicsHtml(data);
            const select = document.getElementById('analyticsPaperSelect');
            paperName.textContent = `For ${select.options[select.selectedIndex]?.text || 'the selected paper'}, weakest first.`;
        } catch (err) {
            body.innerHTML = `<p class="text-sm text-bad">Could not load analytics: ${this.esc(err.message)}</p>`;
            topicsBody.innerHTML = '';
        }
    }

    analyticsHtml(d) {
        if (!d.sittings) return '<p class="text-sm text-muted">No one has finished this paper yet.</p>';
        const bar = pct => `<span class="inline-block h-1.5 w-24 overflow-hidden rounded-full bg-line align-middle"><span class="block h-full" style="width:${pct}%;background:${this.scoreColor(pct)}"></span></span>`;
        return `
            <p class="mb-4 text-sm text-muted">${this.esc(d.sittings)} finished ${d.sittings === 1 ? 'sitting' : 'sittings'} · class average <span class="text-ink">${this.esc(d.averagePercent ?? 0)}%</span>.
                Teacher-adjusted grades are included.</p>
            <div class="relative overflow-x-auto">
                <table class="w-full table-fixed text-left text-sm md:min-w-[640px]">
                    <thead><tr class="border-b border-line">
                        <th class="eyebrow w-[42%] whitespace-nowrap py-3 pr-4">Question</th><th class="eyebrow w-[20%] whitespace-nowrap py-3 pr-4">Topic</th>
                        <th class="eyebrow w-[22%] whitespace-nowrap py-3 pr-4">Average</th><th class="eyebrow w-[16%] whitespace-nowrap py-3 pr-4">Right / Part / Wrong</th>
                    </tr></thead>
                    <tbody>${d.questions.map(q => `
                        <tr class="border-b border-line align-top">
                            <td class="max-w-[28rem] py-3 pr-4"><span class="num text-muted">${q.index + 1}.</span> ${this.esc(q.text ?? 'Question text not recorded')}</td>
                            <td class="py-3 pr-4 text-xs text-muted">${this.esc(q.topicTag)}</td>
                            <td class="num whitespace-nowrap py-3 pr-4">${q.answers ? `${bar(q.averagePercent)} ${this.esc(q.averagePercent)}%` : '<span class="text-muted">—</span>'}
                                ${q.answers >= 3 && q.averagePercent < 50 ? '<span class="pill pill-accent ml-1">Low scores</span>' : ''}</td>
                            <td class="num whitespace-nowrap py-3 pr-4 text-muted">${this.esc(q.correct)} / ${this.esc(q.partial)} / ${this.esc(q.incorrect)}${q.timedOut ? ` · ${this.esc(q.timedOut)} timed out` : ''}</td>
                        </tr>`).join('')}</tbody>
                </table>
            </div>
            <p class="mt-4 text-xs text-muted">A question most students get wrong may mean the answer key is too narrow. Open a few answers in Student submissions before blaming the class.</p>`;
    }

    topicsHtml(d) {
        if (!d.sittings) return '<p class="text-sm text-muted">No one has finished this paper yet.</p>';
        const bar = pct => `<span class="inline-block h-1.5 w-24 overflow-hidden rounded-full bg-line align-middle"><span class="block h-full" style="width:${pct}%;background:${this.scoreColor(pct)}"></span></span>`;
        return `
            <div class="relative overflow-x-auto">
                <table class="w-full table-fixed text-left text-sm md:min-w-[520px]">
                    <thead><tr class="border-b border-line">
                        <th class="eyebrow w-[8%] whitespace-nowrap py-3 pr-4">Rank</th><th class="eyebrow w-[34%] whitespace-nowrap py-3 pr-4">Topic</th>
                        <th class="eyebrow w-[42%] whitespace-nowrap py-3 pr-4">Average</th><th class="eyebrow w-[16%] whitespace-nowrap py-3 pr-4">Answers</th>
                    </tr></thead>
                    <tbody>${d.topics.map((t, i) => `
                        <tr class="border-b border-line align-top">
                            <td class="num py-3 pr-4 text-muted">${i + 1}</td>
                            <td class="py-3 pr-4">${this.esc(t.topicTag)}</td>
                            <td class="num whitespace-nowrap py-3 pr-4">${bar(t.averagePercent)} ${this.esc(t.averagePercent)}%</td>
                            <td class="num py-3 pr-4 text-muted">${this.esc(t.answers)}</td>
                        </tr>`).join('')}</tbody>
                </table>
            </div>`;
    }

    // The owner's teacher accounts. Anyone else gets a hidden panel (the API refuses them anyway).
    async renderTeachers() {
        const panel = document.getElementById('teachersPanel');
        const owner = window.authManager.isOwner();
        panel.classList.toggle('hidden', !owner);
        if (!owner) return;
        const list = document.getElementById('teacherList');
        try {
            const teachers = await window.dataStore.getTeachers();
            list.innerHTML = teachers.length
                ? teachers.map(t => `
                    <div class="rule-row flex items-center justify-between gap-4 py-3">
                        <div class="min-w-0">
                            <p class="truncate">${this.esc(t.name)}</p>
                            <p class="truncate text-xs text-muted">${this.esc(t.email)}</p>
                        </div>
                        <button type="button" data-remove-teacher="${this.esc(t.id)}" data-teacher-name="${this.esc(t.name)}" class="btn btn-danger btn-sm">Remove</button>
                    </div>`).join('')
                : '<p class="rule-row py-3 text-sm text-muted">No teachers yet. Add one below.</p>';
        } catch (err) {
            list.innerHTML = `<p class="text-sm text-bad">Could not load teachers: ${this.esc(err.message)}</p>`;
        }
    }

    renderActivity(audit) {
        document.getElementById('auditList').innerHTML = audit.length
            ? audit.map(a => `
                <div class="rule-row py-3 text-sm">
                    <p><span class="text-ink">${this.esc(a.actor)}</span> ${this.esc(a.action)}</p>
                    <p class="num mt-0.5 text-xs text-muted">${this.esc(a.target)} · ${this.esc(this.when(a.at))}</p>
                </div>`).join('')
            : '<p class="text-sm text-muted">Nothing yet. Grade changes, deletions and retake approvals will be listed here.</p>';
    }

    // Students are grouped by class (gradeLevel). Every registered student is
    // listed; those with no exams get an empty-state dashboard.
    toggleAdminStudentPage(force) {
        const page = document.getElementById('adminStudentPage');
        const main = document.getElementById('adminMain');
        const btn = document.getElementById('adminDashboardToggle');
        if (!page || !main || !btn) return;
        const open = typeof force === 'boolean' ? force : page.classList.contains('hidden');
        page.classList.toggle('hidden', !open);
        main.classList.toggle('hidden', open);
        btn.setAttribute('aria-pressed', String(open));
        btn.textContent = open ? 'Back to management' : 'Student dashboard';
    }

    renderAdminClasses() {
        const tabs = document.getElementById('adminClassTabs');
        const classTrigger = document.getElementById('adminClassTrigger');
        const classLabel = document.getElementById('adminClassLabel');
        const trigger = document.getElementById('adminStudentTrigger');
        const label = document.getElementById('adminStudentLabel');
        const list = document.getElementById('adminStudentList');
        const panel = document.getElementById('adminStudentPanel');
        const hint = document.getElementById('adminDashboardHint');
        if (!tabs || !trigger) return;

        const classes = {};
        const classOf = (g) => /^\d+$/.test(String(g).trim()) ? `Class ${String(g).trim()}` : g;
        (this.adminStudents || []).forEach(s => {
            const cls = classes[classOf(s.gradeLevel)] ||= {};
            (cls[s.studentId] ||= { id: s.studentId, name: s.studentName, results: [] }).userId = s.userId;
        });
        (this.adminResults || []).forEach(r => {
            const cls = classes[classOf(r.gradeLevel)] ||= {};
            (cls[r.studentId] ||= { id: r.studentId, name: r.studentName, results: [] }).results.push(r);
        });
        const names = Object.keys(classes).sort((x, y) => x.localeCompare(y, undefined, { numeric: true }));

        const blank = (message) => {
            panel.classList.add('hidden');
            hint.textContent = message;
            hint.classList.remove('hidden');
        };
        const renderClassOptions = (current) => {
            tabs.innerHTML = names.map(n => `<button type="button" role="option" data-class="${this.esc(n)}" aria-selected="${n === current}" class="menu-option">${this.esc(n)}</button>`).join('');
        };
        const setClassMenu = (open) => {
            tabs.classList.toggle('hidden', !open);
            tabs.classList.toggle('flex', open);
            classTrigger.setAttribute('aria-expanded', String(open));
        };
        const setMenu = (open) => {
            list.classList.toggle('hidden', !open);
            list.classList.toggle('flex', open);
            trigger.setAttribute('aria-expanded', String(open));
        };
        const resetStudent = (text) => {
            label.textContent = text;
            setMenu(false);
        };
        const showStudent = (s) => {
            label.textContent = `${s.name} · ${s.id}`;
            list.querySelectorAll('[data-student]').forEach(o => o.setAttribute('aria-selected', String(o.dataset.student === s.id)));
            if (list.contains(document.activeElement)) trigger.focus(); // keyboard picks return to the button
            setMenu(false);
            document.getElementById('adminStudentHeading').textContent = `${s.name} · ${s.id} · ${this.adminClass}`;
            hint.classList.add('hidden');
            panel.classList.remove('hidden');
            this.renderStudentDashboard(s.results, 'adminStudentDashboardBody');
            this.renderAdminStudentTools(s);
        };
        const pickClass = (name) => {
            this.adminClass = name;
            classLabel.textContent = name;
            if (tabs.contains(document.activeElement)) classTrigger.focus();
            setClassMenu(false);
            renderClassOptions(name);
            const students = Object.values(classes[name]).sort((x, y) => x.name.localeCompare(y.name));
            trigger.disabled = false;
            list.innerHTML = students.map(s => {
                const avg = s.results.length ? Math.round(s.results.reduce((t, r) => t + (Number(r.score) || 0), 0) / s.results.length) + '%' : 'no exams';
                return `<button type="button" role="option" data-student="${this.esc(s.id)}" aria-selected="false" class="menu-option"><span class="min-w-0 truncate">${this.esc(s.name)}</span> <span class="num ml-auto shrink-0 text-xs text-muted">${this.esc(s.id)} · ${avg}</span></button>`;
            }).join('');
            resetStudent(`Select a student (${students.length})`);
            blank('Now pick a student to see their performance.');
        };

        if (names.length === 0) {
            tabs.innerHTML = '';
            classTrigger.disabled = true;
            classLabel.textContent = 'No classes';
            trigger.disabled = true;
            list.innerHTML = '';
            resetStudent('No students yet');
            blank('No students have registered yet.');
            return;
        }

        classTrigger.disabled = false;
        classLabel.textContent = 'Select class';
        renderClassOptions(null);
        trigger.disabled = true;
        list.innerHTML = '';
        resetStudent('Select a class first');
        blank('Choose a class, then pick a student, to see their performance.');
        if (names.includes(this.adminClass)) pickClass(this.adminClass);

        tabs.onclick = (e) => {
            const b = e.target.closest('[data-class]');
            if (b) pickClass(b.dataset.class);
        };
        classTrigger.onclick = () => { setMenu(false); setClassMenu(tabs.classList.contains('hidden')); };
        trigger.onclick = () => { setClassMenu(false); setMenu(list.classList.contains('hidden')); };
        list.onclick = (e) => {
            const b = e.target.closest('[data-student]');
            const st = b && classes[this.adminClass]?.[b.dataset.student];
            if (st) showStudent(st);
        };
        if (!this.adminMenuBound) {
            this.adminMenuBound = true;
            const closeMenu = (menuId, listId, triggerId) => {
                document.getElementById(listId)?.classList.add('hidden'); document.getElementById(listId)?.classList.remove('flex');
                document.getElementById(triggerId)?.setAttribute('aria-expanded', 'false');
            };
            document.addEventListener('click', (e) => {
                [['adminStudentMenu', 'adminStudentList', 'adminStudentTrigger'], ['adminClassMenu', 'adminClassTabs', 'adminClassTrigger']].forEach(([m, l, t]) => {
                    const menu = document.getElementById(m);
                    if (menu && !menu.contains(e.target)) closeMenu(m, l, t);
                });
            });
            document.addEventListener('keydown', (e) => {
                if (e.key === 'Escape') {
                    // Focus inside an open menu goes back to its button before the menu closes.
                    const open = document.activeElement?.closest?.('[role="listbox"]');
                    if (open) document.querySelector(`[aria-controls="${open.id}"]`)?.focus();
                    closeMenu('', 'adminStudentList', 'adminStudentTrigger');
                    closeMenu('', 'adminClassTabs', 'adminClassTrigger');
                    return;
                }
                // Arrow keys: on the button they open the menu at the chosen (or first)
                // option; inside it they move between options, Home and End jump.
                const trig = e.target.closest?.('[aria-haspopup="listbox"]');
                const list = e.target.closest?.('[role="listbox"]') || (trig && document.getElementById(trig.getAttribute('aria-controls')));
                if (!list || !['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)) return;
                e.preventDefault();
                if (trig && !trig.disabled && trig.getAttribute('aria-expanded') !== 'true') trig.click();
                const opts = [...list.querySelectorAll('[role="option"]')];
                if (!opts.length) return;
                if (trig) return (list.querySelector('[aria-selected="true"]') || opts[e.key === 'ArrowUp' || e.key === 'End' ? opts.length - 1 : 0]).focus();
                const i = opts.indexOf(document.activeElement);
                const next = e.key === 'Home' ? 0 : e.key === 'End' ? opts.length - 1
                    : Math.max(0, Math.min(opts.length - 1, i + (e.key === 'ArrowDown' ? 1 : -1)));
                opts[next].focus();
            });
        }
    }

    // Below a student's dashboard: retake approvals, then the PDF report.
    async renderAdminStudentTools(student) {
        const body = document.getElementById('adminStudentDashboardBody');
        if (!body) return;
        let tools = document.getElementById('adminStudentTools');
        if (!tools) {
            tools = document.createElement('div');
            tools.id = 'adminStudentTools';
            body.after(tools);
        }
        const className = this.adminClass;
        let attempts = [];
        let loadError = false;
        try {
            attempts = student.userId ? await window.dataStore.getStudentAttempts(student.userId) : [];
        } catch (err) {
            loadError = true;
        }
        tools.innerHTML = `
            <div class="dash-card mt-4">
                <h4 class="eyebrow mb-3">Attempts and retakes</h4>
                ${attempts.length ? attempts.map(p => `
                    <div class="rule-row flex flex-wrap items-center justify-between gap-3 py-3">
                        <div class="min-w-0">
                            <p class="text-sm">${this.esc(p.paperTitle)}</p>
                            <p class="num text-xs text-muted">${p.practice
                                ? `Practice paper · practised ${p.attempts} ${p.attempts === 1 ? 'time' : 'times'}`
                                : `${p.attempts} ${p.attempts === 1 ? 'attempt' : 'attempts'} · ${p.approved ? 'retake approved' : 'locked until approved'}`}</p>
                        </div>
                        ${p.practice ? '' : `<button type="button" data-retake="${p.approved ? 'revoke' : 'approve'}" data-paper="${this.esc(p.paperId)}" class="btn btn-outline btn-sm">${p.approved ? 'Revoke retake' : 'Approve retake'}</button>`}
                    </div>`).join('') : loadError
                    ? '<p class="text-sm text-muted">We could not load this student\'s attempts just now. Please close and reopen this student to try again.</p>'
                    : '<p class="text-sm text-muted">No papers attempted yet.</p>'}
            </div>
            <div class="dash-card mt-4 flex flex-wrap items-center justify-between gap-3">
                <div>
                    <h4 class="eyebrow mb-1">Report</h4>
                    <p class="text-sm text-muted">A PDF summary of ${this.esc(student.name)}'s performance.</p>
                </div>
                <button type="button" id="adminReportBtn" class="btn btn-primary btn-sm">Download report (PDF)</button>
            </div>
            <div class="dash-card mt-4 flex flex-wrap items-center justify-between gap-3">
                <div>
                    <h4 class="eyebrow mb-1">Password</h4>
                    <p class="text-sm text-muted">If ${this.esc(student.name)} has forgotten theirs, issue a temporary one to pass on.</p>
                </div>
                <button type="button" id="adminResetPasswordBtn" class="btn btn-outline btn-sm">Reset password</button>
            </div>
            <div class="dash-card mt-4 flex flex-wrap items-center justify-between gap-3">
                <div>
                    <h4 class="eyebrow mb-1">Delete student</h4>
                    <p class="text-sm text-muted">Erases the account, every result and all saved answers. This cannot be undone.</p>
                </div>
                <button type="button" id="adminDeleteStudentBtn" class="btn btn-danger btn-sm">Delete ${this.esc(student.name)}</button>
            </div>`;
        tools.onclick = async (e) => {
            const retake = e.target.closest('[data-retake]');
            if (retake) {
                retake.disabled = true;
                try {
                    if (retake.dataset.retake === 'approve') await window.dataStore.approveRetake(student.userId, retake.dataset.paper);
                    else await window.dataStore.revokeRetake(student.userId, retake.dataset.paper);
                } catch (err) {
                    alert(err.message || 'Could not update the retake approval.');
                }
                this.renderAdminStudentTools(student);
                return;
            }
            if (e.target.closest('#adminResetPasswordBtn')) {
                if (!student.userId || !confirm(`Set a new temporary password for ${student.name}? Their current password will stop working.`)) return;
                try {
                    const res = await window.dataStore.resetStudentPassword(student.userId);
                    alert(`Temporary password for ${student.name}:\n\n${res.temporaryPassword}\n\nGive it to them now. It is not shown again, and they will be asked to choose their own.`);
                    await this.renderStaffDashboard();
                    this.toggleAdminStudentPage(true);
                } catch (err) {
                    alert(`Could not reset the password: ${err.message}`);
                }
                return;
            }
            if (e.target.closest('#adminDeleteStudentBtn')) {
                if (!student.userId || !confirm(`Delete ${student.name} (${student.id}) and everything stored about them? This cannot be undone.`)) return;
                try {
                    await window.dataStore.deleteStudent(student.userId);
                    tools.remove();
                    await this.renderStaffDashboard();
                    this.toggleAdminStudentPage(true);
                } catch (err) {
                    alert(`Could not delete the student: ${err.message}`);
                }
                return;
            }
            if (e.target.closest('#adminReportBtn')) {
                const btn = document.getElementById('adminReportBtn');
                btn.disabled = true;
                try {
                    await this.downloadStudentReport(student, className, attempts);
                } catch (err) {
                    alert('Could not create the PDF. Check your connection and try again.');
                }
                btn.disabled = false;
            }
        };
    }

    async ensureJsPdf() {
        if (window.jspdf) return;
        await window.documentParser.loadScript('https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js', 'sha384-JcnsjUPPylna1s1fvi1u12X5qjY5OL56iySh75FdtrwhO/SWXgMjoVqcKyIIWOLk');
    }

    async downloadStudentReport(student, className, attempts) {
        await this.ensureJsPdf();
        const results = student.results;
        const scores = results.map(r => Number(r.score) || 0);
        const avg = scores.length ? Math.round(scores.reduce((t, s) => t + s, 0) / scores.length) : 0;
        const topicCounts = {};
        results.forEach(r => (r.strugglingTopics || []).forEach(t => { topicCounts[t] = (topicCounts[t] || 0) + 1; }));
        const topics = Object.entries(topicCounts).sort((x, y) => y[1] - x[1]);
        const insight = results.length ? this.studentInsight(results, avg, topics) : '';
        const fontBytes = new Uint8Array(await (await fetch('/fonts/DepartureMono-Regular.ttf')).arrayBuffer());
        let bin = '';
        for (let i = 0; i < fontBytes.length; i += 0x8000) bin += String.fromCharCode(...fontBytes.subarray(i, i + 0x8000));
        const doc = window.reportPdf.build(window.jspdf.jsPDF, { student, className, insight, topics, fontBase64: btoa(bin) });
        doc.save(`NOAH_report_${student.name.replace(/[^\w]+/g, '_')}_${student.id}.pdf`);
    }

    reportExamEvent(kind) {
        const s = this.examSession;
        if (!s.active || !s.attemptId) return;
        // A flag that fails to send isn't worth interrupting the exam for.
        window.dataStore.logExamEvent(s.attemptId, kind, s.currentQuestionIndex).catch(() => {});
    }

    // --- Answer review ---
    // Each result row has a hidden #review-<id> holder. Opening it loads the
    // graded answers; a teacher also gets a form to adjust each grade.
    bindReviewEvents() {
        document.addEventListener('click', (e) => {
            const open = e.target.closest('[data-review-result]');
            if (open) return this.toggleReview(open.dataset.reviewResult);
            const save = e.target.closest('[data-save-override]');
            if (save) return this.saveOverride(save);
        });
    }

    async toggleReview(resultId, forceOpen = false) {
        const holder = document.getElementById(`review-${resultId}`);
        const btn = document.querySelector(`[data-review-result="${resultId}"]`);
        if (!holder) return;
        const open = forceOpen || holder.classList.contains('hidden');
        holder.classList.toggle('hidden', !open);
        if (btn) btn.setAttribute('aria-expanded', String(open));
        if (!open) return;
        const target = holder.querySelector('td') || holder;
        target.innerHTML = '<div class="py-3"><span class="sr-only">Loading answers…</span>'
            + '<span class="skel w-1/3" aria-hidden="true"></span><span class="skel mt-3 w-2/3" aria-hidden="true"></span><span class="skel mt-3 w-1/2" aria-hidden="true"></span></div>';
        try {
            const admin = window.authManager.isAdmin();
            const [answers, events] = await Promise.all([
                window.dataStore.getResultAnswers(resultId),
                admin ? window.dataStore.getResultEvents(resultId) : []
            ]);
            target.innerHTML = this.eventsHtml(events) + this.answersHtml(resultId, answers, admin);
        } catch (err) {
            target.innerHTML = `<p class="py-3 text-xs text-bad">Could not load answers: ${this.esc(err.message)}</p>`;
        }
    }

    // The page's own notes on the sitting, grouped by kind. Flags to weigh,
    // not proof: a dropped connection or a stray click can cause any of them.
    eventsHtml(events) {
        if (!events.length) return '';
        const labels = { fullscreen_exit: 'Left full screen', tab_hidden: 'Switched away from the exam tab', paste: 'Pasted text' };
        const byKind = {};
        events.forEach(e => (byKind[e.kind] ||= []).push(e.questionIndex == null ? '?' : `Q${e.questionIndex + 1}`));
        return `<div class="rule-row py-3 text-sm">
            <p class="eyebrow">Integrity log</p>
            <p class="mt-1 text-xs text-muted">Noted by the exam page for you to weigh. None of these changed the score.</p>
            <ul class="mt-2 space-y-1">${Object.entries(byKind).map(([k, qs]) =>
                `<li>${this.esc(labels[k] || k)} · ${qs.length}× <span class="text-xs text-muted">(${this.esc(qs.join(', '))})</span></li>`).join('')}</ul>
        </div>`;
    }

    langAttr(text) {
        return VoiceEngine.isHindi(text) ? ' lang="hi"' : '';
    }

    answersHtml(resultId, answers, admin) {
        if (!answers.length) return '<p class="py-3 text-xs text-muted">No answers recorded.</p>';
        const graders = { llm: 'Graded by Gemini', keyword: 'Graded by the keyword matcher', fallback: 'Graded by the keyword matcher because Gemini was unavailable, check this grade', timeout: 'Not answered: time ran out' };
        return `<div class="py-2">${answers.map(a => {
            const adjusted = a.originalScore != null;
            const said = a.transcript == null
                ? '<span class="text-muted">Not recorded (graded before answers were saved)</span>'
                : this.esc(a.transcript.trim()) || '<span class="text-muted">No answer given</span>';
            return `
            <div class="rule-row py-3 text-sm">
                <p class="eyebrow">Question ${a.questionIndex + 1} · ${this.esc(a.topicTag)}</p>
                <p class="mt-1"${this.langAttr(a.questionText)}>${this.esc(a.questionText ?? 'Question text not recorded')}</p>
                <p class="eyebrow mt-3">${admin ? 'Student said' : 'You said'}</p>
                <p class="mt-1"${this.langAttr(a.transcript)}>${said}</p>
                ${a.followUpQuestion ? `
                <p class="eyebrow mt-3">NOAH followed up</p>
                <p class="mt-1">${this.esc(a.followUpQuestion)}</p>
                <p class="mt-1">${a.followUpTranscript == null ? '<span class="text-muted">Not answered</span>' : this.esc(a.followUpTranscript) || '<span class="text-muted">No answer given</span>'}</p>` : ''}
                ${a.feedback ? `<p class="mt-2 text-xs text-muted"${this.langAttr(a.feedback)}>${this.esc(a.feedback)}</p>` : ''}
                <p class="num mt-2">${this.esc(a.score)} / ${this.esc(a.maxScore)}
                    <span class="pill ml-2">${this.esc(a.status.replace('_', ' '))}</span>
                    ${a.scoreBeforeFollowUp != null ? `<span class="pill pill-ok ml-1">Raised by the follow-up from ${this.esc(a.scoreBeforeFollowUp)}</span>` : ''}
                    ${adjusted ? `<span class="pill pill-accent ml-1">Adjusted from ${this.esc(a.originalScore)}</span>` : ''}</p>
                ${adjusted ? `<p class="mt-1 text-xs text-muted">Reason: ${this.esc(a.overrideReason)}${a.overrideBy ? ` · by ${this.esc(a.overrideBy)}` : ''}</p>` : ''}
                ${admin ? `
                <p class="mt-2 text-xs text-muted">${this.esc(graders[a.grader] || 'Grader not recorded (graded before this was tracked)')}${a.confidence != null ? ` · confidence ${Math.round(a.confidence * 100)}%` : ''}</p>
                ${a.sttConfidence != null ? `<p class="text-xs ${a.sttConfidence < 0.6 ? 'text-bad' : 'text-muted'}">Speech recognised at ${Math.round(a.sttConfidence * 100)}%${a.sttConfidence < 0.6 ? ' (the transcript may be wrong, check it before trusting this grade)' : ''}</p>` : ''}
                <div class="mt-2 flex flex-wrap items-center gap-2">
                    <input type="number" min="0" max="${this.esc(a.maxScore)}" value="${this.esc(a.score)}" class="field field-rect w-24" aria-label="New score for question ${a.questionIndex + 1}">
                    <input type="text" maxlength="500" placeholder="Reason for the change" class="field field-rect min-w-[12rem] flex-1" aria-label="Reason for question ${a.questionIndex + 1}">
                    <button type="button" data-save-override data-result="${this.esc(resultId)}" data-question="${a.questionIndex}" class="btn btn-outline btn-sm">Adjust</button>
                </div>` : ''}
            </div>`;
        }).join('')}</div>`;
    }

    async saveOverride(btn) {
        const [scoreInput, reasonInput] = btn.parentElement.querySelectorAll('input');
        const reason = reasonInput.value.trim();
        if (scoreInput.value === '' || reason.length < 3) {
            alert('Enter the new score and a short reason.');
            return;
        }
        btn.disabled = true;
        try {
            await window.dataStore.adjustAnswer(btn.dataset.result, Number(btn.dataset.question), Number(scoreInput.value), reason);
            await this.renderStaffDashboard();
            await this.toggleReview(btn.dataset.result, true);
        } catch (err) {
            btn.disabled = false;
            alert(`Could not adjust the grade: ${err.message}`);
        }
    }

    bindAdminEvents() {
        const addTeacherForm = document.getElementById('addTeacherForm');
        addTeacherForm.addEventListener('submit', async (e) => {
            e.preventDefault();
            await this.withPending(addTeacherForm, 'Adding…', async () => {
                try {
                    await window.dataStore.addTeacher(
                        document.getElementById('newTeacherName').value.trim(),
                        document.getElementById('newTeacherEmail').value.trim(),
                        document.getElementById('newTeacherPassword').value
                    );
                    addTeacherForm.reset();
                    await this.renderTeachers();
                    this.renderActivity(await window.dataStore.getAudit());
                } catch (err) {
                    alert(err.message || 'Could not add this teacher.');
                }
            });
        });
        document.getElementById('teacherList').addEventListener('click', async (e) => {
            const btn = e.target.closest('[data-remove-teacher]');
            if (!btn || !confirm(`Remove ${btn.dataset.teacherName}? They will be signed out at once and can no longer sign in.`)) return;
            btn.disabled = true;
            try {
                await window.dataStore.removeTeacher(btn.dataset.removeTeacher);
                await this.renderTeachers();
                this.renderActivity(await window.dataStore.getAudit());
            } catch (err) {
                btn.disabled = false;
                alert(err.message || 'Could not remove this teacher.');
            }
        });
        const analyticsSelect = document.getElementById('analyticsPaperSelect');
        if (analyticsSelect) analyticsSelect.addEventListener('change', () => this.loadAnalytics(analyticsSelect.value));
        const exportBtn = document.getElementById('exportResultsBtn');
        if (exportBtn) {
            exportBtn.addEventListener('click', async () => {
                exportBtn.disabled = true;
                try {
                    await window.dataStore.downloadResultsCsv();
                } catch (err) {
                    alert(err.message);
                }
                exportBtn.disabled = false;
            });
        }
        const papersTbody = document.getElementById('staffPapersTbody');
        if (papersTbody) {
            papersTbody.addEventListener('click', async (e) => {
                const btn = e.target.closest('[data-delete-paper]');
                if (!btn) return;
                const paperId = btn.dataset.deletePaper;
                if (!confirm('Remove this test paper? Students will no longer be able to take it.')) return;
                try {
                    await window.dataStore.deleteTestPaper(paperId);
                    await this.renderStaffDashboard();
                } catch (err) {
                    alert(`Failed to remove paper: ${err.message}`);
                }
            });
        }
    }
}

window.app = new AppController();
