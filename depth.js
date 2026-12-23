'use strict';

// 3D layer of the home page, without libraries. Everything here is decoration: if this file does not run, or the
// visitor prefers reduced motion, the page keeps its flat design and nothing is hidden.
(() => {
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const styles = document.querySelector('#depth-css');
  if (reducedMotion.matches || !styles || !('IntersectionObserver' in window)) return;
  // depth.css is requested as a print style, so it never delays the first paint. It is switched on once it is here.
  if (!styles.sheet) {
    styles.addEventListener('load', start, { once: true });
    return;
  }
  start();

  function start() {
    styles.media = 'all';
    const root = document.documentElement;
    root.classList.add('depth');
    // If the visitor turns reduced motion on later, the CSS drops its animations and the scene stops.
    let stopScene = () => {};
    reducedMotion.addEventListener('change', event => {
      if (!event.matches) return;
      root.classList.remove('depth');
      stopScene();
    });

    // ---------- Icons with volume: the same drawing stacked in depth ----------
    document.querySelectorAll('.pain-art').forEach(art => {
      const icon = art.querySelector('svg');
      if (!icon) return;
      const turn = document.createElement('div');
      const solid = document.createElement('div');
      turn.className = 'solid-turn';
      solid.className = 'solid';
      const LAYERS = 8;
      for (let i = 0; i < LAYERS; i += 1) {
        const layer = icon.cloneNode(true);
        layer.style.transform = `translateZ(${(i - (LAYERS - 1) / 2) * 2.4}px)`;
        if (i === LAYERS - 1) layer.classList.add('solid-front');
        solid.append(layer);
      }
      turn.append(solid);
      icon.replaceWith(turn);
    });

    // ---------- Website examples: the laptop opens and the phone comes in from the front ----------
    const stage = document.querySelector('.works-stage');
    if (stage) {
      const open = devices => window.requestAnimationFrame(() => window.requestAnimationFrame(() => devices.classList.add('is-open')));
      const stageObserver = new IntersectionObserver(entries => {
        if (!entries[0].isIntersecting) return;
        stageObserver.disconnect();
        stage.classList.add('is-seen');
        const active = stage.querySelector('.work.is-active .devices');
        if (active) open(active);
      }, { threshold: 0.35 });
      stageObserver.observe(stage);
      stage.querySelectorAll('[data-work]').forEach(button => button.addEventListener('click', () => {
        stage.querySelectorAll('.devices').forEach(devices => {
          devices.style.transform = '';
          if (!devices.closest('.work').classList.contains('is-active')) devices.classList.remove('is-open');
          else open(devices);
        });
      }));
      // With a mouse, the pair turns a few degrees towards the pointer. One measurement when the pointer enters.
      if (window.matchMedia('(hover: hover) and (pointer: fine)').matches) {
        let box = null;
        stage.addEventListener('pointerenter', () => { box = stage.getBoundingClientRect(); });
        stage.addEventListener('pointermove', event => {
          if (!box) return;
          const devices = stage.querySelector('.work.is-active .devices');
          const x = (event.clientX - box.left) / box.width - 0.5;
          const y = (event.clientY - box.top) / box.height - 0.5;
          devices.style.transform = `rotateX(${(-y * 5).toFixed(2)}deg) rotateY(${(x * 9).toFixed(2)}deg)`;
        });
        stage.addEventListener('pointerleave', () => {
          box = null;
          stage.querySelectorAll('.devices').forEach(devices => { devices.style.transform = ''; });
        });
        window.addEventListener('scroll', () => { box = null; }, { passive: true });
        stage.addEventListener('pointerover', () => { box = box || stage.getBoundingClientRect(); });
      }
    }

    // ---------- Hero: conversations travelling through space towards the eye ----------
    // Each thread is a conversation. Most arrive. Some fade halfway, and a golden pulse, the follow-up, picks them up.
    const film = document.querySelector('.hero-film');
    const video = document.querySelector('#horus-video');
    const toggle = document.querySelector('#video-toggle');
    if (!film || !video || !toggle) return;
    if (navigator.connection && navigator.connection.saveData) return;

    const VERTEX = `
      attribute vec3 aStart, aBend, aEnd;
      attribute vec4 aInfo; // position along the thread (-1: the pulse itself), seed, 1 if the conversation gets lost, side
      uniform float uTime, uPoint, uLevel;
      uniform vec2 uIris, uTurn, uSize;
      varying vec4 vColor;
      varying float vSide;
      const float CAMERA = 2.6;
      vec3 along(float t) {
        float k = 1. - t;
        vec3 p = k * k * k * aStart + 3. * k * k * t * aBend + 3. * k * t * t * (aEnd * 2.6) + t * t * t * aEnd;
        float cy = cos(uTurn.x), sy = sin(uTurn.x), cx = cos(uTurn.y), sx = sin(uTurn.y);
        p = vec3(cy * p.x + sy * p.z, p.y, cy * p.z - sy * p.x);
        return vec3(p.x, cx * p.y - sx * p.z, sx * p.y + cx * p.z);
      }
      float nearness(vec3 p) { return CAMERA / (CAMERA - min(p.z, 1.9)); }
      // From space to pixels, measured from the pupil.
      vec2 onScreen(vec3 p) { return p.xy * nearness(p) * uSize.y * .5; }
      void main() {
        float phase = fract(uTime * (.075 + .05 * fract(aInfo.y * 7.3)) + aInfo.y);
        float head = phase * 1.12, power = 1.;
        vec3 tint = vec3(.45, .74, 1.);
        if (aInfo.z > .5) {
          if (phase < .4) { head = phase * 1.3; power = 1. - smoothstep(.28, .5, head); }
          else if (phase < .56) { head = .52; power = 0.; }
          else { head = .5 + (phase - .56) * 1.4; power = smoothstep(.5, .56, head); tint = vec3(1., .8, .4); }
        }
        bool isPulse = aInfo.x < 0.;
        float t = isPulse ? min(head, 1.) : aInfo.x;
        vec3 p = along(t);
        float near = nearness(p);
        vec2 at = onScreen(p);
        float ends = smoothstep(0., .16, t) * (1. - smoothstep(.9, 1., t) * .8);
        float haze = clamp(near * .9, .3, 1.5);
        vSide = aInfo.w;
        if (isPulse) {
          gl_PointSize = uPoint * clamp(near, .5, 2.4);
          vColor = vec4(mix(tint, vec3(1.), .35), power * ends * step(head, 1.) * haze);
        } else {
          float behind = head - t;
          float trail = (behind > 0. ? exp(-behind * 7.) : exp(behind * 120.)) * power;
          vec2 way = onScreen(along(t + .01)) - at;
          at += vec2(-way.y, way.x) / max(length(way), .001) * aInfo.w * uPoint * (.055 + .16 * trail) * clamp(near, .45, 2.2);
          vColor = vec4(mix(vec3(.25, .54, .9), tint, trail), (.13 + trail * .95) * ends * haze);
        }
        gl_Position = vec4(uIris + at / (uSize * .5), 0., 1.);
        vColor.a *= uLevel;
      }`;
    const FRAGMENT = `
      precision mediump float;
      varying vec4 vColor;
      varying float vSide;
      uniform bool uRound;
      void main() {
        float a = vColor.a;
        if (uRound) { float d = length(gl_PointCoord - .5) * 2.; a *= exp(-d * d * 5.) * (1. - smoothstep(.8, 1., d)); }
        else a *= 1. - vSide * vSide;
        a = clamp(a, 0., 1.);
        gl_FragColor = vec4(vColor.rgb * a, a);
      }`;

    // The work is split in short steps, so a phone can still answer a tap while the scene is being prepared.
    function startScene() {
      const canvas = document.createElement('canvas');
      canvas.className = 'hero-threads';
      const gl = canvas.getContext('webgl', { alpha: true, antialias: false, depth: false, powerPreference: 'low-power', failIfMajorPerformanceCaveat: true });
      if (!gl) return;
      const compile = (type, source) => {
        const shader = gl.createShader(type);
        gl.shaderSource(shader, source);
        gl.compileShader(shader);
        return shader;
      };
      const program = gl.createProgram();
      gl.attachShader(program, compile(gl.VERTEX_SHADER, VERTEX));
      gl.attachShader(program, compile(gl.FRAGMENT_SHADER, FRAGMENT));
      gl.linkProgram(program);
      const parallel = gl.getExtension('KHR_parallel_shader_compile');
      const waitForProgram = () => {
        if (parallel && !gl.getProgramParameter(program, parallel.COMPLETION_STATUS_KHR)) window.setTimeout(waitForProgram, 60);
        else window.setTimeout(() => runScene(canvas, gl, program), 0);
      };
      window.setTimeout(waitForProgram, 60);
    }

    function runScene(canvas, gl, program) {
      if (reducedMotion.matches || !gl.getProgramParameter(program, gl.LINK_STATUS)) return;
      gl.useProgram(program);

      // Same random sequence on every visit, so the composition is the one that was reviewed.
      let state = 20261;
      const random = () => {
        state = (state * 16807) % 2147483647;
        return state / 2147483647;
      };
      const small = window.matchMedia('(max-width: 900px)').matches;
      const THREADS = small ? 38 : 72;
      const SEGMENTS = 44;
      const data = [];
      const heads = [];
      for (let i = 0; i < THREADS; i += 1) {
        const angle = (i / THREADS) * Math.PI * 2 + random() * 0.3;
        const reach = 1.7 + random() * 1.7;
        const deep = -1.5 + random() * 2.9;
        const at = (radius, turn, z) => [Math.cos(angle + turn) * radius, Math.sin(angle + turn) * radius, z];
        const start = at(reach, 0, deep);
        const bend = at(reach * 0.62, 0.55, deep * 0.9);
        const end = at(0.17, 1.05, 0);
        const seed = random();
        const lost = i % 3 === 0 ? 1 : 0;
        const vertex = (t, side) => [...start, ...bend, ...end, t, seed, lost, side];
        for (let s = 0; s < SEGMENTS; s += 1) {
          const from = s / SEGMENTS;
          const to = (s + 1) / SEGMENTS;
          data.push(...vertex(from, -1), ...vertex(from, 1), ...vertex(to, -1), ...vertex(to, -1), ...vertex(from, 1), ...vertex(to, 1));
        }
        heads.push(...vertex(-1, 0));
      }
      const ribbonVertices = THREADS * SEGMENTS * 6;
      gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data.concat(heads)), gl.STATIC_DRAW);
      ['aStart', 'aBend', 'aEnd', 'aInfo'].forEach((name, index) => {
        const location = gl.getAttribLocation(program, name);
        gl.enableVertexAttribArray(location);
        gl.vertexAttribPointer(location, index === 3 ? 4 : 3, gl.FLOAT, false, 52, index * 12);
      });
      const uniform = {};
      ['uTime', 'uSize', 'uPoint', 'uLevel', 'uIris', 'uTurn', 'uRound'].forEach(name => { uniform[name] = gl.getUniformLocation(program, name); });
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

      // The film is cropped like object-fit: cover, so the pupil has to be located for each size.
      const FILM = { width: 1280, height: 720, irisX: 0.491, irisY: 0.442, scale: 1.05 };
      let density = Math.min(window.devicePixelRatio || 1, small ? 1.25 : 1.5);
      function resize() {
        const width = film.clientWidth;
        const height = film.clientHeight;
        canvas.width = Math.round(width * density);
        canvas.height = Math.round(height * density);
        gl.viewport(0, 0, canvas.width, canvas.height);
        const cover = Math.max(width / FILM.width, height / FILM.height) * FILM.scale;
        gl.uniform2f(uniform.uSize, canvas.width, canvas.height);
        gl.uniform2f(uniform.uIris, ((FILM.irisX - 0.5) * FILM.width * cover) / (width / 2), -((FILM.irisY - 0.5) * FILM.height * cover) / (height / 2));
        gl.uniform1f(uniform.uPoint, (small ? 13 : 17) * density);
      }

      const aim = { x: 0, y: 0 };
      const turn = { x: 0, y: 0 };
      window.addEventListener('pointermove', event => {
        if (event.pointerType !== 'mouse') return;
        aim.x = event.clientX / window.innerWidth - 0.5;
        aim.y = event.clientY / window.innerHeight - 0.5;
      }, { passive: true });

      let frame = 0;
      let last = 0;
      let time = 0;
      let level = 0;
      let slowTotal = 0;
      let samples = 0;
      let visible = false;
      let ended = false;
      function draw(now) {
        frame = window.requestAnimationFrame(draw);
        const delta = Math.min(now - last, 100);
        last = now;
        time += delta / 1000;
        level = Math.min(1, level + delta / 1600);
        const ease = 1 - Math.exp(-delta / 420);
        turn.x += (aim.x * 0.5 + Math.sin(time * 0.16) * 0.14 - turn.x) * ease;
        turn.y += (aim.y * 0.28 + Math.sin(time * 0.11 + 1) * 0.07 - turn.y) * ease;
        gl.uniform1f(uniform.uTime, time);
        gl.uniform1f(uniform.uLevel, level);
        gl.uniform2f(uniform.uTurn, turn.x, turn.y);
        gl.clear(gl.COLOR_BUFFER_BIT);
        gl.uniform1i(uniform.uRound, 0);
        gl.drawArrays(gl.TRIANGLES, 0, ribbonVertices);
        gl.uniform1i(uniform.uRound, 1);
        gl.drawArrays(gl.POINTS, ribbonVertices, THREADS);
        video.style.transform = `perspective(1100px) rotateX(${(-turn.y * 11).toFixed(3)}deg) rotateY(${(turn.x * 11).toFixed(3)}deg) scale(${FILM.scale})`;
        // A device that cannot keep up first gets fewer pixels and then keeps only the film.
        slowTotal += delta;
        samples += 1;
        if (samples === 60) {
          if (slowTotal / samples > 36) {
            if (density > 1) {
              density = 1;
              resize();
            } else finish();
          }
          slowTotal = 0;
          samples = 0;
        }
      }
      function sync() {
        const running = !ended && visible && !document.hidden && toggle.dataset.playing === 'true';
        if (running && !frame) {
          last = performance.now();
          frame = window.requestAnimationFrame(draw);
        } else if (!running && frame) {
          window.cancelAnimationFrame(frame);
          frame = 0;
        }
      }
      function finish() {
        ended = true;
        sync();
        canvas.remove();
        video.style.transform = '';
      }
      stopScene = finish;
      canvas.addEventListener('webglcontextlost', finish);
      film.append(canvas);
      resize();
      new ResizeObserver(resize).observe(film);
      new IntersectionObserver(entries => {
        visible = entries[0].isIntersecting;
        sync();
      }).observe(film);
      // The pause button of the film also pauses the threads.
      new MutationObserver(sync).observe(toggle, { attributes: true, attributeFilter: ['data-playing'] });
      document.addEventListener('visibilitychange', sync);
    }

    // The scene waits for the page: it never competes with the text, the fonts or the first image.
    const whenIdle = window.requestIdleCallback ? callback => window.requestIdleCallback(callback, { timeout: 2500 }) : callback => window.setTimeout(callback, 600);
    if (document.readyState === 'complete') whenIdle(startScene);
    else window.addEventListener('load', () => whenIdle(startScene), { once: true });
  }
})();
