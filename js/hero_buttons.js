/**
 * Landing Student/Admin buttons. At rest a black ">" sits in a small white box at
 * the left end. On hover or keyboard focus the box glides to the right end while
 * a lemon-green fill (drawn in a small WebGL canvas behind the label) follows it;
 * small white chevrons then flow left to right behind the box until the pointer
 * or focus leaves, and everything reverses. A soft sheen over the whole canvas
 * gives the button and its box a gentle gloss on white and on lemon alike.
 * One canvas per button. The loop runs only while moving or hovered and stops
 * completely at rest. Without WebGL, or with reduced motion, nothing here runs
 * and the CSS fallback (a static box, white to lemon green) applies.
 */
import * as THREE from 'three';

const GREEN = 0xc8f31d;
const OMEGA = 12;          // critically damped spring: settles in about 500ms
const SPACING = 30;        // px between the small chevrons
const SPEED = 55;          // px per second
const BORDER = 1.5, RADIUS = 4; // the box matches the button's border and radius
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

function chevronGeometry() {
    const s = new THREE.Shape();
    [[0, 0], [2.4, 0], [7, 5], [2.4, 10], [0, 10], [4.6, 5]].forEach(([x, y], i) => (i ? s.lineTo(x, y) : s.moveTo(x, y)));
    const g = new THREE.ShapeGeometry(s);
    g.translate(-3.5, -5, 0); // centred on its own origin
    return g;
}

function roundedRect(size, r) {
    const s = new THREE.Shape(), a = size / 2;
    s.moveTo(-a + r, -a);
    s.lineTo(a - r, -a); s.quadraticCurveTo(a, -a, a, -a + r);
    s.lineTo(a, a - r); s.quadraticCurveTo(a, a, a - r, a);
    s.lineTo(-a + r, a); s.quadraticCurveTo(-a, a, -a, a - r);
    s.lineTo(-a, -a + r); s.quadraticCurveTo(-a, -a, -a + r, -a);
    return s;
}

// Vertical sheen: a soft white light over the top, a faint shade toward the bottom.
const SHEEN_FRAG = `
    varying vec2 vUv;
    uniform float uH;
    void main() {
        float y = vUv.y;
        float hi = 0.30 * smoothstep(0.42, 1.0, y) + 0.35 * smoothstep(1.0 - 2.0 / uH, 1.0 - 0.5 / uH, y);
        float lo = 0.07 * (1.0 - smoothstep(0.0, 0.55, y));
        float a = hi + lo;
        gl_FragColor = vec4(vec3(hi / max(a, 1e-4)), a);
    }`;
const SHEEN_VERT = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }';

function setUp(btn) {
    const arrow = btn.querySelector('svg');
    const label = btn.querySelector('.btn-hero-label');
    const canvas = document.createElement('canvas');
    canvas.setAttribute('aria-hidden', 'true');
    let renderer;
    try {
        renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'low-power' });
    } catch (err) {
        return; // no WebGL: the CSS fallback stays
    }
    renderer.setClearColor(0x000000, 0);
    btn.insertBefore(canvas, btn.firstChild);

    const scene = new THREE.Scene();
    const camera = new THREE.OrthographicCamera(0, 1, 1, 0, -1, 1);
    // Every layer is drawn in renderOrder: fill, chevrons, box, sheen on top.
    const layer = (mesh, order) => { mesh.renderOrder = order; mesh.material.transparent = true; mesh.material.depthTest = false; return mesh; };
    const unit = new THREE.PlaneGeometry(1, 1);
    const fill = layer(new THREE.Mesh(unit, new THREE.MeshBasicMaterial({ color: GREEN })), 0);
    const sheenMat = new THREE.ShaderMaterial({ uniforms: { uH: { value: 1 } }, vertexShader: SHEEN_VERT, fragmentShader: SHEEN_FRAG });
    const sheen = layer(new THREE.Mesh(unit, sheenMat), 4);
    const chevGeo = chevronGeometry();
    const chevMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0 });
    let chevrons = null;
    const box = new THREE.Group();
    scene.add(fill, box, sheen);

    // The box: a faint lip below for depth, a dark border ring, a white face.
    let boxSize = 0;
    const buildBox = (S) => {
        box.children.forEach((m) => m.geometry.dispose());
        box.clear();
        const inner = roundedRect(S - 2 * BORDER, RADIUS - BORDER);
        const ring = roundedRect(S, RADIUS);
        ring.holes.push(new THREE.Path(inner.getPoints()));
        const lip = layer(new THREE.Mesh(new THREE.ShapeGeometry(roundedRect(S, RADIUS)), new THREE.MeshBasicMaterial({ color: 0x111111, opacity: 0.16 })), 2);
        lip.position.y = -1.5;
        box.add(
            lip,
            layer(new THREE.Mesh(new THREE.ShapeGeometry(ring), new THREE.MeshBasicMaterial({ color: 0x111111, opacity: 0.8 })), 3),
            layer(new THREE.Mesh(new THREE.ShapeGeometry(inner), new THREE.MeshBasicMaterial({ color: 0xffffff })), 3),
        );
        boxSize = S;
    };

    let w = 0, h = 0, x0 = 0, x1 = 0, labelX = 0, count = 0;
    const dummy = new THREE.Object3D();
    const resize = () => {
        w = btn.clientWidth; h = btn.clientHeight;
        if (!w || !h) return;
        renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
        renderer.setSize(w, h, false);
        camera.right = w; camera.top = h; camera.updateProjectionMatrix();
        // the box starts one padding in and ends one padding from the right (an svg has no offsetWidth)
        const cs = getComputedStyle(btn), S = parseFloat(getComputedStyle(arrow).width);
        x0 = parseFloat(cs.paddingLeft); x1 = w - parseFloat(cs.paddingRight) - S;
        if (S !== boxSize) buildBox(S);
        if (label) labelX = label.offsetLeft;
        sheen.scale.set(w, h, 1); sheen.position.set(w / 2, h / 2, 0); sheenMat.uniforms.uH.value = h;
        const n = Math.ceil(w / SPACING) + 2;
        if (n !== count) {
            if (chevrons) { scene.remove(chevrons); chevrons.dispose(); }
            chevrons = layer(new THREE.InstancedMesh(chevGeo, chevMat, n), 1);
            scene.add(chevrons); count = n;
        }
        draw(performance.now());
    };

    let p = 0, v = 0, target = 0, last = 0, raf = 0;
    const draw = (now) => {
        const edge = p * w, ax = x0 + p * (x1 - x0); // ax: the box's left edge
        fill.scale.set(Math.max(edge, 0.0001), h, 1);
        fill.position.set(edge / 2, h / 2, 0);
        box.position.set(ax + boxSize / 2, h / 2, 0);
        arrow.style.transform = `translateX(${(p * (x1 - x0)).toFixed(2)}px)`;
        if (label) {
            label.style.opacity = String(1 - smooth(0.3, 0.8, p));
            // the box wipes the label away as it passes, so the two never overlap
            const cut = ax + boxSize + 2 - labelX;
            label.style.clipPath = cut > 0 ? `inset(0 0 0 ${cut.toFixed(2)}px)` : '';
        }
        chevMat.opacity = smooth(0.5, 1, p);
        const span = count * SPACING, shift = (now / 1000) * SPEED;
        for (let i = 0; i < count; i++) {
            const x = ((i * SPACING + shift) % span) - SPACING;
            // only on the green, and never touching or past the box
            dummy.position.set(x, h / 2, 0);
            dummy.scale.setScalar(x < Math.min(edge - 4, ax - 8) ? 1 : 0);
            dummy.updateMatrix();
            chevrons.setMatrixAt(i, dummy.matrix);
        }
        chevrons.instanceMatrix.needsUpdate = true;
        renderer.render(scene, camera);
    };
    const tick = (now) => {
        const dt = Math.min((now - last) / 1000, 0.05);
        last = now;
        // semi-implicit step of a critically damped spring toward the target
        v += (OMEGA * OMEGA * (target - p) - 2 * OMEGA * v) * dt;
        p += v * dt;
        const settled = Math.abs(target - p) < 0.0005 && Math.abs(v) < 0.001;
        if (settled) { p = target; v = 0; }
        draw(now);
        raf = settled && target === 0 ? 0 : requestAnimationFrame(tick); // hovered: chevrons keep flowing
    };
    const go = (t) => {
        target = t;
        if (!raf) { last = performance.now(); raf = requestAnimationFrame(tick); }
    };

    let hovered = false, focused = false;
    const update = () => go(hovered || focused ? 1 : 0);
    btn.addEventListener('pointerenter', () => { hovered = true; update(); });
    btn.addEventListener('pointerleave', () => { hovered = false; update(); });
    btn.addEventListener('focus', () => { focused = btn.matches(':focus-visible'); update(); });
    btn.addEventListener('blur', () => { focused = false; update(); });

    const ro = new ResizeObserver(resize);
    ro.observe(btn);
    canvas.addEventListener('webglcontextlost', (e) => {
        e.preventDefault();
        cancelAnimationFrame(raf); raf = 0;
        btn.classList.remove('btn-hero-gl');
        arrow.style.transform = '';
        if (label) { label.style.opacity = ''; label.style.clipPath = ''; }
        canvas.remove();
    });
    btn.classList.add('btn-hero-gl');
    resize();
}

function start() {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    document.querySelectorAll('.btn-hero').forEach(setUp); // the browser frees the contexts on unload
}

// Idle, so creating two WebGL contexts never delays the first paint.
(window.requestIdleCallback || ((f) => setTimeout(f, 300)))(start, { timeout: 1500 });
