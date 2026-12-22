// Moonlight Time Exchange: the orbit in the hero.
// The orbit of the logo turns whole around the Earth, one turn every two
// minutes, while its plane tips slightly. Each frame is drawn on the GPU
// (WebGL2) from assets/orbit/orbit-field.png, the distance field of the orbit,
// and passed through the same contour press as the still logo. Without WebGL2,
// or with reduced motion requested, the still image stays on screen.

class MoonlightMark {

// The mark, live. The orbit of the logo turns whole around the Earth, one
// turn in two minutes, while its plane tips a little and back; every frame it
// goes through the press on the GPU (two blurs and three levels drawn as
// lines). The orbit sits above the wordmark and never crosses it.
makeGL(canvas, P, imgs) {
  const gl = canvas.getContext('webgl2', { premultipliedAlpha: true, antialias: false, alpha: true });
  if (!gl) return null;
  const half = gl.getExtension('EXT_color_buffer_half_float') || gl.getExtension('EXT_color_buffer_float');
  const VS = `#version 300 es
in vec2 p; void main(){ gl_Position = vec4(p, 0., 1.); }`;
  const HEAD = `#version 300 es
precision highp float; out vec4 o; uniform vec2 res;`;
  const MASK = HEAD + `
uniform sampler2D fld, grn, ko; uniform float t, s, devU, rigid, rot, koK;
uniform vec4 plate; uniform vec2 earth; uniform float ks, U;
uniform vec2 c; uniform vec4 box; uniform float FAR, STEP, HOLD, SOFT, ER;
vec2 uvOf(vec2 q){ return (q - box.xy) / box.zw; }
float rd(sampler2D T, vec2 q, int ch, float cv){ vec2 u = uvOf(q); if (any(lessThan(u, vec2(0.))) || any(greaterThan(u, vec2(1.)))) return cv; vec4 v = texture(T, u); return ch == 0 ? v.r : v.g; }
vec2 turn(vec2 q, float deg){ float a = radians(deg); vec2 d = q - c; d.y /= s; return c + vec2(-sin(a) * d.y + cos(a) * d.x, cos(a) * d.y + sin(a) * d.x); }
float sdf(vec2 q){ return (rd(fld, q, 0, 1.) - .5) * 2. * FAR; }
float band(vec2 q){ return rd(fld, q, 1, 0.); }
void main(){
  vec2 f = vec2(gl_FragCoord.x, res.y - gl_FragCoord.y);
  vec2 pl = plate.xy + f / res * plate.zw;
  vec2 q = c + (pl - earth) / ks;
  if (rigid > .5) {
    float F0 = sdf(turn(q, rot));
    if (distance(q, c) < ER) F0 = sdf(q);
    float ink0 = clamp(.5 - F0 * U * devU, 0., 1.) * (1. - koK * texture(ko, f / res).r);
    o = vec4(ink0, 0., 0., 1.); return;
  }
  float a = -t * STEP, b = (1. - t) * STEP;
  vec2 qa = turn(q, a), qb = turn(q, b);
  float others = 0.;
  for (int j = -3; j <= 0; j++) others = max(others, step(.5, band(turn(q, float(j) * STEP - t * STEP))));
  float born = clamp(step(.5, band(qb)) - others, 0., 1.);
  float dying = clamp(step(.5, band(turn(q, -4. * STEP - t * STEP))) - others, 0., 1.);
  float m = t * (1. - dying) * (1. - born) + born;
  float fade = t * t * (3. - 2. * t);
  float hb = clamp((rd(grn, qb, 0, 1.) - fade) / SOFT + .5, 0., 1.);
  float hd = clamp((fade - rd(grn, qa, 0, 0.)) / SOFT + .5, 0., 1.);
  float F = (1. - m) * sdf(qa) + m * sdf(qb) + HOLD * (born * hb + dying * hd);
  if (distance(q, c) < ER) F = sdf(q);
  float ink = clamp(.5 - F * U * devU, 0., 1.);
  ink *= 1. - koK * texture(ko, f / res).r;
  o = vec4(ink, 0., 0., 1.);
}`;
  const BLUR = HEAD + `
uniform sampler2D src; uniform vec2 dir; uniform float sig;
void main(){
  vec2 uv = gl_FragCoord.xy / res; float acc = 0., wsum = 0.;
  int r = int(ceil(sig * 3.));
  for (int i = -64; i <= 64; i++) { if (i < -r || i > r) continue; float w = exp(-float(i * i) / (2. * sig * sig)); acc += texture(src, uv + dir * float(i) / res).r * w; wsum += w; }
  o = vec4(acc / wsum, 0., 0., 1.);
}`;
  const LINES = HEAD + `
uniform sampler2D src; uniform float lw; uniform vec3 ink;
float v(vec2 d){ return texture(src, (gl_FragCoord.xy + d) / res).r; }
void main(){
  float c0 = v(vec2(0.));
  vec2 g = vec2(v(vec2(1., 0.)) - v(vec2(-1., 0.)), v(vec2(0., 1.)) - v(vec2(0., -1.))) * .5;
  float gl = max(length(g), 1e-5), a = 0.;
  for (int k = 1; k <= 3; k++) { float L = float(k) * .25; a = max(a, clamp(lw * .5 + .5 - abs(c0 - L) / gl, 0., 1.)); }
  o = vec4(ink * a, a);
}`;
  const prog = (fs) => {
    const p = gl.createProgram();
    for (const [type, src] of [[gl.VERTEX_SHADER, VS], [gl.FRAGMENT_SHADER, fs]]) {
      const sh = gl.createShader(type); gl.shaderSource(sh, src); gl.compileShader(sh);
      if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(sh));
      gl.attachShader(p, sh);
    }
    gl.bindAttribLocation(p, 0, 'p'); gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    const u = {}; const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
    for (let i = 0; i < n; i++) { const name = gl.getActiveUniform(p, i).name; u[name] = gl.getUniformLocation(p, name); }
    return { p, u };
  };
  const pm = prog(MASK), pb = prog(BLUR), pl = prog(LINES);
  const buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  const tex = (img, linear) => {
    const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
    const f = linear ? gl.LINEAR : gl.NEAREST;
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, f); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, f);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return t;
  };
  const tF = tex(imgs.field, true), tG = tex(imgs.grain, true), tK = tex(imgs.keepout, true);
  let W = 0, H = 0, fb = [];
  const target = () => {
    const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
    if (half) gl.texImage2D(gl.TEXTURE_2D, 0, gl.R16F, W, H, 0, gl.RED, gl.HALF_FLOAT, null);
    else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, W, H, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    const f = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, f);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
    return { t, f };
  };
  const size = () => {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.max(1, Math.round(canvas.clientWidth * dpr)), h = Math.max(1, Math.round(canvas.clientHeight * dpr));
    if (w === W && h === H) return;
    W = w; H = h; canvas.width = W; canvas.height = H;
    for (const x of fb) { gl.deleteTexture(x.t); gl.deleteFramebuffer(x.f); }
    fb = [target(), target()];
  };
  const bindTex = (unit, t) => { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t); };
  const draw = (phase, opt) => {
    opt = opt || {};
    size();
    const t = ((phase % 1) + 1) % 1, devU = W / P.plate[2];
    const tn = opt.nodT == null ? t : opt.nodT;
    const s = 1 - P.nod * (1 - Math.cos(2 * Math.PI * tn)) / 2;
    gl.viewport(0, 0, W, H); gl.disable(gl.BLEND);
    // 1: ink
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb[0].f); gl.useProgram(pm.p); const u = pm.u;
    bindTex(0, tF); bindTex(1, tG); bindTex(2, tK);
    gl.uniform1i(u.fld, 0); gl.uniform1i(u.grn, 1); gl.uniform1i(u.ko, 2);
    gl.uniform2f(u.res, W, H); gl.uniform1f(u.t, t); gl.uniform1f(u.s, s); gl.uniform1f(u.devU, devU);
    gl.uniform4f(u.plate, ...P.plate); gl.uniform2f(u.earth, ...P.earth); gl.uniform1f(u.ks, P.ks); gl.uniform1f(u.U, P.ks / P.k);
    gl.uniform2f(u.c, ...P.src_c); gl.uniform4f(u.box, ...P.box);
    gl.uniform1f(u.rigid, opt.rigid ? 1 : 0); gl.uniform1f(u.rot, opt.rot || 0); gl.uniform1f(u.koK, opt.ko == null ? 1 : opt.ko);
    gl.uniform1f(u.FAR, P.far); gl.uniform1f(u.STEP, P.step); gl.uniform1f(u.HOLD, P.hold); gl.uniform1f(u.SOFT, P.soft); gl.uniform1f(u.ER, P.earth_r);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    // 2, 3: the press softens it
    gl.useProgram(pb.p); gl.uniform2f(pb.u.res, W, H); gl.uniform1f(pb.u.sig, P.sigma * devU); gl.uniform1i(pb.u.src, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb[1].f); bindTex(0, fb[0].t); gl.uniform2f(pb.u.dir, 1, 0); gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb[0].f); bindTex(0, fb[1].t); gl.uniform2f(pb.u.dir, 0, 1); gl.drawArrays(gl.TRIANGLES, 0, 3);
    // 4: its levels as lines
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.useProgram(pl.p);
    gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
    gl.uniform2f(pl.u.res, W, H); gl.uniform1i(pl.u.src, 0); bindTex(0, fb[0].t);
    gl.uniform1f(pl.u.lw, P.lw * devU); gl.uniform3f(pl.u.ink, 0x85 / 255, 0x49 / 255, 0xc2 / 255);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };
  return { draw, lost: () => gl.isContextLost() };

}
loadImg(src) {
return new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = src; });
}
frame(phase) {
this.live.draw(0, { rigid: 1, rot: -phase * 360, ko: 0, nodT: (phase * 5) % 1 });
}
shouldRun() {
return this.live && this.ready && !this.reduced && this.inView && !document.hidden;
}
update() {
if (!this.live) return;
if (this.shouldRun()) {
if (this.raf) return;
let last = performance.now();
const tick = (now) => {
this.phase = (this.phase + (now - last) / 1000 / this.P.seconds) % 1; last = now;
this.frame(this.phase);
this.raf = requestAnimationFrame(tick);
};
this.raf = requestAnimationFrame(tick);
} else {
if (this.raf) cancelAnimationFrame(this.raf);
this.raf = null;
if (this.reduced) { this.phase = 0; this.frame(0); }
}
}
componentDidMount() {
this.phase = 0; this.inView = true;
this.P = {"plate": [276.8518, -90.6461, 600, 600], "earth": [576.8518, 209.3539], "ks": 1.87899276, "k": 9.6, "src_c": [263.408266, 257.022177], "box": [0.0, 0.0976407, 510.0, 466.804719], "far": 60.0, "step": 35.4, "nod": 0.12, "hold": 30.0, "soft": 0.04, "earth_r": 24.0, "lw": 2.9606, "sigma": 1.84603, "seconds": 120};
this.mq = window.matchMedia('(prefers-reduced-motion: reduce)');
this.reduced = this.mq.matches;
this.onMq = () => { this.reduced = this.mq.matches; this.update(); };
this.mq.addEventListener('change', this.onMq);
this.onVis = () => this.update();
document.addEventListener('visibilitychange', this.onVis);
if (this.canvas && window.IntersectionObserver) {
this.io = new IntersectionObserver((es) => { this.inView = es[0].isIntersecting; this.update(); });
this.io.observe(this.canvas);
}
if (this.canvas && window.ResizeObserver) {
this.ro = new ResizeObserver(() => { if (this.live && !this.raf) this.frame(this.phase); });
this.ro.observe(this.canvas);
}
this.loadImg('assets/orbit/orbit-field.png').then((field) => {
if (this.gone || !this.canvas) return;
let live = null;
try { live = this.makeGL(this.canvas, this.P, { field, grain: field, keepout: field }); } catch (e) { live = null; }
if (!live) return;
this.live = live;
this.frame(0);
this.canvas.style.opacity = 1;
// the canvas fades in over the still; the orbit starts once it covers it
this.fadeT = setTimeout(() => { if (this.gone) return; document.getElementById('mte-still').style.opacity = 0; this.ready = true; this.update(); }, 650);
}).catch(() => {});
}
}
const mark = new MoonlightMark();
mark.canvas = document.getElementById('mte-canvas');
mark.componentDidMount();
