// What moves without the cargo: the clouds, the sea and the ship on it at the top of the page, and the
// water under the hull at the bottom. Two small WebGL programs over still pictures (ship/). A browser
// without WebGL 2 gets the picture as it is.
(() => {
  const VERTEX = `#version 300 es
in vec2 corner; out vec2 at;
void main(){ at = vec2(corner.x, 1. - corner.y); gl_Position = vec4(corner * 2. - 1., 0., 1.); }`;

  const COMMON = `#version 300 es
precision highp float; precision highp int;
in vec2 at; out vec4 paint;
uniform vec2 size; uniform float time, day;
float hash(vec2 p){ uvec2 q = uvec2(ivec2(p)) * uvec2(1597334673u, 3812015801u); return float((q.x ^ q.y) * 1597334673u) / 4294967295.; }
float noise(vec2 p){
  vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
/* The swell on a flat sea: far is 0 at the horizon and 1 at the foot of the picture. */
float swell(float x, float far){
  float depth = 1. / (far + .055);
  vec2 p = vec2(x * depth * .011, depth * 5.);
  return noise(p + vec2(time * .22, time * .9)) * .6 + noise(p * vec2(2.3, 2.1) - vec2(time * .35, -time * 1.3)) * .4;
}
`;

  // view: scale, left, top of the picture in the window. bob: how far the ship moved, and how much it leans.
  const SCENE = `${COMMON}
uniform sampler2D scene, sky, outline;
uniform vec3 view, bob; uniform vec4 lit, spot; uniform vec2 look, pivot, beacon;
const float HORIZON = 1231.;
vec3 heaven(vec2 p){ return texture(sky, vec2((p.x + 700.) / 3800., abs(p.y) / 1240.)).rgb; }
void main(){
  vec2 here = at * size, p = (here - view.yz) / view.x;
  vec3 c;
  if (p.y < HORIZON) {
    // Clouds go faster overhead than far away. Two copies take turns, so that they never stop.
    float high = clamp((HORIZON - p.y) / HORIZON, 0., 1.), a = fract(time / 52.), b = fract(a + .5);
    vec2 way = vec2(-1., .1) * (10. + 190. * high), q = p + look * (6. + 16. * high);
    q.y = min(q.y, HORIZON);
    c = mix(heaven(q - way * (a - .5)), heaven(q - way * (b - .5)), abs(a * 2. - 1.));
  } else {
    float far = clamp((p.y - HORIZON) / (1668. - HORIZON), 0., 1.), s = swell(p.x - 1200., far);
    vec2 shift = vec2(s - .5, (s - .5) * .35) * (5. + 26. * far) * view.x;
    c = texture(scene, (here + shift) / size).rgb;
    c *= 1. + (s - .5) * (.25 + .5 * far);
    // A container that answers lights the water under it.
    vec4 away = (vec4(p.x + (s - .5) * 120.) - spot) / 110.;
    float below = dot(exp(-away * away), lit) * smoothstep(1395., 1470., p.y);
    c += vec3(1., .42, .26) * below * smoothstep(.42, .8, s) * .75;
  }
  float haze = exp(-pow((p.y - HORIZON + 14.) / 74., 2.)) * (.3 + .7 * noise(vec2(p.x * .0032 - time * .035, p.y * .012 + time * .02)));
  c = mix(c, mix(vec3(.40, .38, .43), vec3(.84, .88, .92), day), haze * .42);

  float turn = -bob.z; vec2 from = here - pivot - bob.xy;
  vec2 still = pivot + vec2(from.x * cos(turn) - from.y * sin(turn), from.x * sin(turn) + from.y * cos(turn));
  float ship = texture(outline, still / size).r;
  c = mix(c, texture(scene, still / size).rgb, ship);

  // The lamp on the mast.
  float lamp = length((still - view.yz) / view.x - beacon), pulse = .55 + .45 * pow(.5 + .5 * sin(time * 1.7), 3.);
  c += vec3(1., .9, .74) * (exp(-lamp * .13) + .22 * exp(-lamp * .03)) * pulse * mix(1., .55, day);
  float low = noise(vec2(p.x * .0021 + time * .05, p.y * .009 - time * .03)) * exp(-pow((p.y - 1500.) / 120., 2.));
  c = mix(c, mix(vec3(.30, .29, .35), vec3(.86, .9, .94), day), low * .16);
  paint = vec4(c + (hash(gl_FragCoord.xy) - .5) / 255., 1.);
}`;

  // The same water seen from the quay. What it mirrors is the hull above it, upside down, and the sky
  // where a wave leans enough: the slope of the waves says which.
  const FOOT = `${COMMON}
float waves(vec2 p, float fine){
  float sum = 0., part = .5;
  for (int i = 0; i < 5; i++) {
    sum += part * (1. - smoothstep(.16, .5, fine)) * noise(p + vec2(time * .1, -time * (.34 + .16 * float(i))));
    p = mat2(1.85, .34, -.30, 1.8) * p; part *= .54; fine *= 1.8;
  }
  return sum;
}
void main(){
  vec2 here = at * size; float far = clamp(here.y / size.y, 0., 1.);
  float deepness = here.y + 96., away = 330. / deepness;
  vec2 p = vec2((here.x - size.x * .5) * away * .0092, away * 11.);
  float fine = 3630. / (deepness * deepness); // how many waves a pixel holds: those too small to show are left out
  float high = waves(p, fine), slope = (waves(p + vec2(0., .16), fine) - high) / .16, side = (waves(p + vec2(.16, 0.), fine) - high) / .16;
  float up = here.y * 1.05 + (slope * .9 + side * .35) * (30. + 300. * far), soft = 3. + 26. * far;
  vec3 red = mix(vec3(.62, .13, .09), vec3(.78, .22, .16), day), line = mix(vec3(.70, .66, .62), vec3(.93, .91, .88), day);
  vec3 navy = mix(vec3(.075, .083, .145), vec3(.13, .16, .28), day), sky = mix(vec3(.40, .37, .46), vec3(.74, .84, .93), day);
  vec3 deep = mix(vec3(.022, .027, .045), vec3(.07, .20, .27), day);
  vec3 c = mix(red, line, smoothstep(72. - soft, 72. + soft, up));
  c = mix(c, navy, max(smoothstep(82. - soft, 82. + soft, up), smoothstep(.2, .55, far)));
  c = mix(c, sky, smoothstep(250., 500., up + 60. * far));
  c = mix(deep, c, mix(.86, .42, far));
  c += mix(vec3(.30, .24, .20), vec3(.40, .42, .40), day) * smoothstep(.55, 1.1, slope + side * .4) * far * .35;
  c *= mix(.45, 1., smoothstep(0., 13., here.y + slope * 5.));
  paint = vec4(c + (hash(gl_FragCoord.xy) - .5) / 255., 1.);
}`;

  const program = (canvas, fragment) => {
    const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, powerPreference: 'low-power' });
    if (!gl) return null;
    const made = gl.createProgram();
    for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, fragment]]) {
      const shader = gl.createShader(type);
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      gl.attachShader(made, shader);
    }
    gl.linkProgram(made);
    if (!gl.getProgramParameter(made, gl.LINK_STATUS)) return null;
    gl.useProgram(made);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
    const corner = gl.getAttribLocation(made, 'corner');
    gl.enableVertexAttribArray(corner);
    gl.vertexAttribPointer(corner, 2, gl.FLOAT, false, 0, 0);
    const places = new Map();
    const set = (name, ...values) => {
      if (!places.has(name)) places.set(name, gl.getUniformLocation(made, name));
      gl[`uniform${values.length}f`](places.get(name), ...values);
    };
    const pictures = [];
    const picture = (name, source) => {
      let unit = pictures.findIndex((one) => one.name === name);
      if (unit < 0) {
        unit = pictures.push({ name, texture: gl.createTexture() }) - 1;
        gl.uniform1i(gl.getUniformLocation(made, name), unit);
      }
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, pictures[unit].texture);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
      for (const [key, value] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]])
        gl.texParameteri(gl.TEXTURE_2D, key, value);
    };
    const draw = () => {
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    };
    return { set, picture, draw };
  };

  const isDay = () => document.documentElement.getAttribute('data-theme') === 'light';

  /** The top of the page. ship.js says when to draw it, and how the ship leans. */
  window.seaScene = (canvas, map) => {
    const made = program(canvas, SCENE);
    const flat = made ? null : canvas.getContext('2d');
    let view;
    let ready = false;
    return {
      moves: Boolean(made),
      /** Cuts the pictures to this window once: the program then reads them pixel for pixel. */
      prepare(art, at, width, height) {
        const ratio = Math.min(devicePixelRatio || 1, 1.5);
        view = { ...at, width, height };
        canvas.width = Math.round(width * ratio);
        canvas.height = Math.round(height * ratio);
        const cut = (image) => {
          const c = document.createElement('canvas');
          c.width = canvas.width;
          c.height = canvas.height;
          const to = c.getContext('2d');
          to.imageSmoothingQuality = 'high';
          const lay = () => to.drawImage(image, at.x * ratio, at.y * ratio, map.w * at.scale * ratio, map.h * at.scale * ratio);
          // Under the foot of the picture, if it stands above the bottom: the same water, turned over.
          to.save();
          to.translate(0, 2 * (at.y + map.h * at.scale) * ratio);
          to.scale(1, -1);
          lay();
          to.restore();
          lay();
          return c;
        };
        if (flat) flat.drawImage(cut(art.scene), 0, 0);
        else {
          made.picture('scene', cut(art.scene));
          made.picture('outline', cut(art.outline));
          made.picture('sky', art.sky);
        }
        ready = true;
      },
      draw({ time, bob, look, lit, spot, pivot }) {
        if (!made || !ready) return;
        made.set('size', view.width, view.height);
        made.set('view', view.scale, view.x, view.y);
        made.set('time', time);
        made.set('day', isDay() ? 1 : 0);
        made.set('bob', bob.x, bob.y, bob.turn);
        made.set('pivot', pivot.x, pivot.y);
        made.set('look', look.x, look.y);
        made.set('lit', ...lit);
        made.set('spot', ...spot);
        made.set('beacon', map.beacon[0], map.beacon[1]);
        made.draw();
      },
    };
  };

  /** The foot of the page: it draws itself, and only while it is on the screen. */
  const foot = document.getElementById('water');
  const made = program(foot, FOOT);
  if (!made) return;
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  let seen = false;
  let frame = 0;
  let last = 0;
  const draw = (now) => {
    frame = 0;
    if (!seen || document.hidden) return;
    if (!still.matches) frame = requestAnimationFrame(draw);
    if (now - last < 30 && !still.matches) return;
    last = now;
    made.set('size', foot.clientWidth, foot.clientHeight);
    made.set('time', still.matches ? 12 : (now / 1000) % 3600);
    made.set('day', isDay() ? 1 : 0);
    made.draw();
  };
  const wake = () => {
    if (!frame) frame = requestAnimationFrame(draw);
  };
  new ResizeObserver(() => {
    const ratio = Math.min(devicePixelRatio || 1, 1.5);
    foot.width = Math.max(1, Math.round(foot.clientWidth * ratio));
    foot.height = Math.max(1, Math.round(foot.clientHeight * ratio));
    wake();
  }).observe(foot);
  new IntersectionObserver(([entry]) => {
    seen = entry.isIntersecting;
    wake();
  }).observe(foot);
  new MutationObserver(wake).observe(document.documentElement, { attributeFilter: ['data-theme'] });
  document.addEventListener('visibilitychange', wake);
})();
