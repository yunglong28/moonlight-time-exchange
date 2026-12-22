/**
 * Moonlight Time Exchange — the turning orbit in the hero.
 *
 * The orbit of the logo turns whole around the Earth (one turn every two
 * minutes) while its plane tips slightly and back. Every frame is drawn on the
 * GPU with WebGL2 and goes through the same "contour press" as the still logo:
 *
 *   1. ink    the orbit's ink, read from a signed distance field
 *             (assets/orbit/orbit-field.png) turned and tipped around the Earth
 *   2. blur   two separable Gaussian passes, as the press softens its image
 *   3. lines  the softened ink's three levels (0.25, 0.5, 0.75) drawn as lines
 *
 * The still image (assets/images/orbit-still.png) is the first frame. It stays
 * on screen without WebGL2, while the field loads, and when the visitor asks
 * for reduced motion.
 */

/* ---------- Parameters ---------- */

const FIELD_URL = 'assets/orbit/orbit-field.png';
const INK = [0x85 / 255, 0x49 / 255, 0xc2 / 255]; // Violet #8549C2
const MAX_PIXEL_RATIO = 2;
const FADE_MS = 650;                              // matches the CSS transition

const ORBIT = {
  secondsPerTurn: 120,
  tiltsPerTurn: 5,   // the plane tips and returns five times per turn
  tilt: 0.12,        // deepest tip: the orbit flattens by 12 % in height

  // The field covers the orbit's source diagram (510 × 467 px, padded).
  // Distances in the field are in "big" px: 9.6 per source px.
  fieldBox: [0, 0.0976407, 510, 466.804719], // x, y, width, height (source px)
  earth: [263.408266, 257.022177],            // Earth in source px
  earthRadius: 24,                            // the Earth does not turn
  fieldRange: 60,                             // the field holds ±60 big px
  bigPerSource: 9.6,

  // The canvas shows a 600 × 600 window of the logo grid around the Earth.
  view: 600,
  logoPerSource: 1.87899276, // logo grid units per source px

  // The press, in logo grid units.
  lineWidth: 2.9606,
  blurSigma: 1.84603,
};

/* ---------- Shaders ---------- */

const VERTEX = `#version 300 es
in vec2 position;
void main() { gl_Position = vec4(position, 0.0, 1.0); }`;

const INK_PASS = `#version 300 es
precision highp float;
uniform sampler2D field;
uniform vec2 resolution;   // canvas size, device px
uniform vec4 fieldBox;     // field rectangle in source px
uniform vec2 earth;        // centre of rotation, source px
uniform float sourcePerPixel;
uniform float bigPerPixel;
uniform float angle;       // radians
uniform float squash;      // 1.0 = flat, < 1.0 = tipped
uniform float fieldRange;
uniform float earthRadius;
out vec4 color;

float distanceAt(vec2 p) {
  vec2 uv = (p - fieldBox.xy) / fieldBox.zw;
  if (any(lessThan(uv, vec2(0.0))) || any(greaterThan(uv, vec2(1.0)))) return fieldRange;
  return (texture(field, uv).r - 0.5) * 2.0 * fieldRange;
}

void main() {
  vec2 pixel = vec2(gl_FragCoord.x, resolution.y - gl_FragCoord.y) - resolution * 0.5;
  vec2 d = pixel * sourcePerPixel;                    // offset from the Earth, source px
  vec2 p = earth + d;
  if (length(d) >= earthRadius) {
    d.y /= squash;                                    // undo the tip
    float c = cos(angle), s = sin(angle);
    p = earth + vec2(c * d.x - s * d.y, s * d.x + c * d.y);
  }
  float ink = clamp(0.5 - distanceAt(p) / bigPerPixel, 0.0, 1.0);
  color = vec4(ink, 0.0, 0.0, 1.0);
}`;

const BLUR_PASS = `#version 300 es
precision highp float;
uniform sampler2D source;
uniform vec2 resolution;
uniform vec2 direction;    // (1, 0) or (0, 1)
uniform float sigma;       // device px
out vec4 color;

void main() {
  vec2 uv = gl_FragCoord.xy / resolution;
  int radius = int(ceil(sigma * 3.0));
  float sum = 0.0, weights = 0.0;
  for (int i = -32; i <= 32; i++) {
    if (abs(i) > radius) continue;
    float w = exp(-float(i * i) / (2.0 * sigma * sigma));
    sum += texture(source, uv + direction * float(i) / resolution).r * w;
    weights += w;
  }
  color = vec4(sum / weights, 0.0, 0.0, 1.0);
}`;

const LINE_PASS = `#version 300 es
precision highp float;
uniform sampler2D source;
uniform vec2 resolution;
uniform float lineWidth;   // device px
uniform vec3 ink;
out vec4 color;

float level(vec2 offset) { return texture(source, (gl_FragCoord.xy + offset) / resolution).r; }

void main() {
  float v = level(vec2(0.0));
  vec2 gradient = 0.5 * vec2(level(vec2(1.0, 0.0)) - level(vec2(-1.0, 0.0)),
                             level(vec2(0.0, 1.0)) - level(vec2(0.0, -1.0)));
  float slope = max(length(gradient), 1e-5);
  float alpha = 0.0;
  for (int k = 1; k <= 3; k++) {
    float distanceToLine = abs(v - float(k) * 0.25) / slope;   // device px
    alpha = max(alpha, clamp(lineWidth * 0.5 + 0.5 - distanceToLine, 0.0, 1.0));
  }
  color = vec4(ink * alpha, alpha);                            // premultiplied
}`;

/* ---------- WebGL helpers ---------- */

function compileProgram(gl, fragmentSource) {
  const program = gl.createProgram();
  for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, fragmentSource]]) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader));
    gl.attachShader(program, shader);
  }
  gl.bindAttribLocation(program, 0, 'position');
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program));

  const uniforms = {};
  for (let i = 0; i < gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS); i++) {
    const { name } = gl.getActiveUniform(program, i);
    uniforms[name] = gl.getUniformLocation(program, name);
  }
  return { program, uniforms };
}

function createTexture(gl, width, height, source, internalFormat, format, type) {
  const texture = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, texture);
  if (source) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
  else gl.texImage2D(gl.TEXTURE_2D, 0, internalFormat, width, height, 0, format, type, null);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  return texture;
}

/* ---------- Renderer ---------- */

function createRenderer(canvas, fieldImage) {
  const gl = canvas.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: false });
  if (!gl) return null;

  // Half-float targets keep the blurred ink smooth; 8-bit is the fallback.
  const halfFloat = gl.getExtension('EXT_color_buffer_half_float') || gl.getExtension('EXT_color_buffer_float');
  const ink = compileProgram(gl, INK_PASS);
  const blur = compileProgram(gl, BLUR_PASS);
  const lines = compileProgram(gl, LINE_PASS);

  // One triangle that covers the whole viewport.
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

  const field = createTexture(gl, 0, 0, fieldImage);
  let width = 0;
  let height = 0;
  let targets = [];

  function makeTarget() {
    const texture = halfFloat
      ? createTexture(gl, width, height, null, gl.R16F, gl.RED, gl.HALF_FLOAT)
      : createTexture(gl, width, height, null, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE);
    const framebuffer = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
    return { texture, framebuffer };
  }

  function resize() {
    const ratio = Math.min(window.devicePixelRatio || 1, MAX_PIXEL_RATIO);
    const w = Math.max(1, Math.round(canvas.clientWidth * ratio));
    const h = Math.max(1, Math.round(canvas.clientHeight * ratio));
    if (w === width && h === height) return;
    width = canvas.width = w;
    height = canvas.height = h;
    for (const t of targets) {
      gl.deleteTexture(t.texture);
      gl.deleteFramebuffer(t.framebuffer);
    }
    targets = [makeTarget(), makeTarget()];
  }

  function useTexture(texture) {
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, texture);
  }

  /** Draws the orbit at `phase` (0 to 1 = one full turn). */
  function draw(phase) {
    resize();
    const pixelsPerUnit = width / ORBIT.view;                    // device px per logo unit
    const sourcePerPixel = 1 / (pixelsPerUnit * ORBIT.logoPerSource);
    const tipPhase = (phase * ORBIT.tiltsPerTurn) % 1;
    const squash = 1 - ORBIT.tilt * (1 - Math.cos(2 * Math.PI * tipPhase)) / 2;

    gl.viewport(0, 0, width, height);
    gl.disable(gl.BLEND);

    // 1. ink
    gl.bindFramebuffer(gl.FRAMEBUFFER, targets[0].framebuffer);
    gl.useProgram(ink.program);
    useTexture(field);
    const u = ink.uniforms;
    gl.uniform1i(u.field, 0);
    gl.uniform2f(u.resolution, width, height);
    gl.uniform4f(u.fieldBox, ...ORBIT.fieldBox);
    gl.uniform2f(u.earth, ...ORBIT.earth);
    gl.uniform1f(u.sourcePerPixel, sourcePerPixel);
    gl.uniform1f(u.bigPerPixel, ORBIT.bigPerSource * sourcePerPixel);
    gl.uniform1f(u.angle, -2 * Math.PI * phase); // negative: the same direction as the previous version
    gl.uniform1f(u.squash, squash);
    gl.uniform1f(u.fieldRange, ORBIT.fieldRange);
    gl.uniform1f(u.earthRadius, ORBIT.earthRadius);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    // 2. blur, horizontal then vertical
    gl.useProgram(blur.program);
    gl.uniform1i(blur.uniforms.source, 0);
    gl.uniform2f(blur.uniforms.resolution, width, height);
    gl.uniform1f(blur.uniforms.sigma, ORBIT.blurSigma * pixelsPerUnit);
    for (const [from, to, direction] of [[0, 1, [1, 0]], [1, 0, [0, 1]]]) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, targets[to].framebuffer);
      useTexture(targets[from].texture);
      gl.uniform2f(blur.uniforms.direction, ...direction);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }

    // 3. lines, onto the visible canvas
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.useProgram(lines.program);
    useTexture(targets[0].texture);
    gl.uniform1i(lines.uniforms.source, 0);
    gl.uniform2f(lines.uniforms.resolution, width, height);
    gl.uniform1f(lines.uniforms.lineWidth, ORBIT.lineWidth * pixelsPerUnit);
    gl.uniform3f(lines.uniforms.ink, ...INK);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  return { draw };
}

/* ---------- Playback ---------- */

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = reject;
    image.src = src;
  });
}

async function start() {
  const canvas = document.getElementById('orbit-live');
  const still = document.getElementById('orbit-still');
  if (!canvas || !still) return;

  const renderer = createRenderer(canvas, await loadImage(FIELD_URL));
  if (!renderer) return; // no WebGL2: the still image stays

  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  let phase = 0;
  let frame = null;
  let onScreen = true;
  let ready = false;

  const shouldPlay = () => ready && onScreen && !document.hidden && !reducedMotion.matches;

  function update() {
    if (shouldPlay()) {
      if (frame !== null) return;
      let last = performance.now();
      const tick = (now) => {
        phase = (phase + (now - last) / 1000 / ORBIT.secondsPerTurn) % 1;
        last = now;
        renderer.draw(phase);
        frame = requestAnimationFrame(tick);
      };
      frame = requestAnimationFrame(tick);
    } else {
      if (frame !== null) cancelAnimationFrame(frame);
      frame = null;
      if (reducedMotion.matches) {
        phase = 0;
        renderer.draw(0);
      }
    }
  }

  // Fade the live canvas in over the still, then start turning.
  renderer.draw(0);
  canvas.style.opacity = '1';
  setTimeout(() => {
    still.style.opacity = '0';
    ready = true;
    update();
  }, FADE_MS);

  new IntersectionObserver(([entry]) => {
    onScreen = entry.isIntersecting;
    update();
  }).observe(canvas);
  new ResizeObserver(() => { if (frame === null) renderer.draw(phase); }).observe(canvas);
  document.addEventListener('visibilitychange', update);
  reducedMotion.addEventListener('change', update);
}

start().catch(() => { /* keep the still image */ });
