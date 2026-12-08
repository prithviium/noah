/**
 * Landing scroll-in: every [data-scroll] item rises into place the first time it
 * enters the viewport. Hidden only once this script runs (html.scroll-ready),
 * so without JS, or with reduced motion, everything simply shows.
 */
(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches || !('IntersectionObserver' in window)) return;
    const items = document.querySelectorAll('[data-scroll]');
    if (!items.length) return;
    const io = new IntersectionObserver((entries) => {
        for (const e of entries) {
            if (!e.isIntersecting) continue;
            e.target.classList.add('is-in');
            io.unobserve(e.target); // once only: scrolling back up doesn't replay it
        }
    }, { rootMargin: '0px 0px -12% 0px' });
    document.documentElement.classList.add('scroll-ready');
    items.forEach((el) => io.observe(el));
})();
