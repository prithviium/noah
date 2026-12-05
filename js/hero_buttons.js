/**
 * Landing Student/Admin buttons. At rest a white ">" sits in a full-height black box
 * at the left end. On hover or keyboard focus the box glides to the right end while
 * a lemon-green fill (drawn in a small WebGL canvas behind the label) follows it;
 * small white chevrons then flow left to right behind the box until the pointer
 * or focus leaves, and everything reverses. A keycap light gives depth: the face
 * is lit from above (on white and on lemon alike), the black box has a bevel, the
 * light leans toward the pointer while hovered, and it dims while pressed. The
 * physical edge and the press sink are CSS (box-shadow, translate).
 * One canvas per button. The loop runs only while moving or hovered and stops
 * completely at rest. Without WebGL, or with reduced motion, nothing here runs
 * and the CSS fallback (a static black box, white to lemon green) applies.
 */
import * as THREE from 'three';

const GREEN = 0xc8f31d;
const OMEGA = 12;          // critically damped spring: settles in about 500ms
const SPACING = 30;        // px between the small chevrons
const SPEED = 55;          // px per second
const INNER_RADIUS = 2.5; // the button's 4px radius less its 1.5px border, so the box fits the curve at either end
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

function chevronGeometry() {
    const s = new THREE.Shape();
    [[0, 0], [2.4, 0], [7, 5], [2.4, 10], [0, 10], [4.6, 5]].forEach(([x, y], i) => (i ? s.lineTo(x, y) : s.moveTo(x, y)));
    const g = new THREE.ShapeGeometry(s);
    g.translate(-3.5, -5, 0); // centred on its own origin
    return g;
}

function roundedRect(width, height, r) {
    const s = new THREE.Shape(), a = width / 2, b = height / 2;
    s.moveTo(-a + r, -b);
    s.lineTo(a - r, -b); s.quadraticCurveTo(a, -b, a, -b + r);
    s.lineTo(a, b - r); s.quadraticCurveTo(a, b, a - r, b);
    s.lineTo(-a + r, b); s.quadraticCurveTo(-a, b, -a, b - r);
    s.lineTo(-a, -b + r); s.quadraticCurveTo(-a, -b, -a + r, -b);
    return s;
}

// Face light: white over the top with a bright top edge, shade toward the bottom,
// a soft glow that leans toward the pointer (uGlow, uLx), all dimmed while pressed.
const SHEEN_FRAG = `
    varying vec2 vUv;
    uniform float uH, uGlow, uLx, uPress;
    void main() {
        float y = vUv.y;
        float hi = 0.36 * smoothstep(0.40, 1.0, y) + 0.40 * smoothstep(1.0 - 2.0 / uH, 1.0 - 0.5 / uH, y);
        hi += 0.16 * uGlow * (1.0 - smoothstep(0.0, 0.5, abs(vUv.x - uLx))) * smoothstep(0.2, 1.0, y);
        hi *= 1.0 - 0.5 * uPress;
        float lo = (0.11 + 0.05 * uPress) * (1.0 - smoothstep(0.0, 0.6, y));
        float a = hi + lo;
        gl_FragColor = vec4(vec3(hi / max(a, 1e-4)), a);
    }`;
const SHEEN_VERT = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }';
// The black box as a raised block: darker low, lighter high, a lit top and left
// bevel and a shaded bottom and right one. Drawn above the face light.
const BOX_FRAG = `
    varying vec2 vP;
    uniform vec2 uHalf;
    uniform float uPress;
    void main() {
        float t = (vP.y + uHalf.y) / (2.0 * uHalf.y);
        float lit = 1.0 - 0.5 * uPress;
        float c = mix(0.02, 0.10 + 0.07 * lit, t);
        c += 0.22 * lit * (1.0 - smoothstep(0.5, 3.0, uHalf.y - vP.y));
        c += 0.10 * lit * (1.0 - smoothstep(0.5, 3.0, vP.x + uHalf.x));
        c -= 0.06 * (1.0 - smoothstep(0.5, 3.5, vP.y + uHalf.y));
        c -= 0.04 * (1.0 - smoothstep(0.5, 3.0, uHalf.x - vP.x));
        gl_FragColor = vec4(vec3(clamp(c, 0.0, 1.0)), 1.0);
    }`;
const BOX_VERT = 'varying vec2 vP; void main() { vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }';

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
    // Every layer is drawn in renderOrder: fill, chevrons, face light, box.
    const layer = (mesh, order) => { mesh.renderOrder = order; mesh.material.transparent = true; mesh.material.depthTest = false; return mesh; };
    const unit = new THREE.PlaneGeometry(1, 1);
    const fill = layer(new THREE.Mesh(unit, new THREE.MeshBasicMaterial({ color: GREEN })), 0);
    const press = { value: 0 };
    const sheenMat = new THREE.ShaderMaterial({ uniforms: { uH: { value: 1 }, uGlow: { value: 0 }, uLx: { value: 0.5 }, uPress: press }, vertexShader: SHEEN_VERT, fragmentShader: SHEEN_FRAG });
    const sheen = layer(new THREE.Mesh(unit, sheenMat), 2);
    const chevGeo = chevronGeometry();
    const chevMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0 });
    let chevrons = null;
    // The box: a bevelled black tile the full height of the button.
    const boxMat = new THREE.ShaderMaterial({ uniforms: { uHalf: { value: new THREE.Vector2(1, 1) }, uPress: press }, vertexShader: BOX_VERT, fragmentShader: BOX_FRAG });
    const box = layer(new THREE.Mesh(new THREE.BufferGeometry(), boxMat), 3);
    scene.add(fill, box, sheen);
    let boxSize = 0, boxH = 0;
    const buildBox = (S) => {
        box.geometry.dispose();
        box.geometry = new THREE.ShapeGeometry(roundedRect(S, h, INNER_RADIUS));
        boxMat.uniforms.uHalf.value.set(S / 2, h / 2);
        boxSize = S; boxH = h;
    };

    let w = 0, h = 0, x0 = 0, x1 = 0, labelX = 0, count = 0;
    const dummy = new THREE.Object3D();
    const resize = () => {
        w = btn.clientWidth; h = btn.clientHeight;
        if (!w || !h) return;
        renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
        renderer.setSize(w, h, false);
        camera.right = w; camera.top = h; camera.updateProjectionMatrix();
        // the box runs from the very left end to the very right end (an svg has no offsetWidth)
        const S = parseFloat(getComputedStyle(arrow).width);
        x0 = 0; x1 = w - S;
        if (S !== boxSize || h !== boxH) buildBox(S);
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
    let lx = 0.5, lxTarget = 0.5, pr = 0, prTarget = 0; // light x (0..1) and press amount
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
        sheenMat.uniforms.uGlow.value = Math.max(p, 0);
        sheenMat.uniforms.uLx.value = lx;
        press.value = pr;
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
        lx += (lxTarget - lx) * Math.min(1, dt * 10);
        pr += (prTarget - pr) * Math.min(1, dt * 30);
        const settled = Math.abs(target - p) < 0.0005 && Math.abs(v) < 0.001 && Math.abs(prTarget - pr) < 0.002;
        if (settled) { p = target; v = 0; pr = prTarget; }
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
    btn.addEventListener('pointerleave', () => { hovered = false; prTarget = 0; update(); });
    btn.addEventListener('pointermove', (e) => {
        const r = btn.getBoundingClientRect();
        lxTarget = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width));
    });
    btn.addEventListener('pointerdown', () => { prTarget = 1; update(); });
    for (const t of ['pointerup', 'pointercancel']) btn.addEventListener(t, () => { prTarget = 0; update(); });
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
