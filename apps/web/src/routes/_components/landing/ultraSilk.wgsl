struct Params {
  resolution: vec2f,
  mouse: vec2f,
  time: f32,
  // Pointer influence: 0 once the pointer leaves the canvas, 1 while over it.
  cursor: f32,
}

@group(0) @binding(0) var<uniform> params: Params;

const VOID = vec3f(0.0235, 0.0235, 0.0235);
const NIGHT = vec3f(0.0706, 0.0078, 0.1098);
const DEEP = vec3f(0.1490, 0.0157, 0.2078);
const VIOLET = vec3f(0.2941, 0.0431, 0.4196);
const PLUM = vec3f(0.6627, 0.3137, 0.7176);
const MAGENTA = vec3f(0.7569, 0.4118, 0.8078);
const LAVENDER = vec3f(0.7804, 0.6784, 0.9804);
const LILAC = vec3f(0.8902, 0.8000, 1.0);
const PEARL = vec3f(0.9529, 0.9098, 1.0);

fn band(distance: f32, width: f32) -> f32 {
  let n = distance / width;
  return exp(-n * n);
}

fn span(x: f32) -> f32 {
  return smoothstep(-300.0, 250.0, x) * (1.0 - smoothstep(1250.0, 1800.0, x));
}

fn wave(x: f32, base: f32, slope: f32, amplitude: f32, phase: f32, t: f32) -> f32 {
  return base - slope * (x - 720.0)
    + amplitude * sin(x * 0.0061 + phase + t * 0.26)
    + amplitude * 0.35 * sin(x * 0.0029 - phase - t * 0.18);
}

fn hash(p: vec2f) -> f32 {
  return fract(sin(dot(p, vec2f(12.9898, 78.233))) * 43758.5453);
}

// Coordinates follow the 1440x900 "slice" viewBox of the static SVG, so the cross-fade lines up.
fn viewBox(uv: vec2f) -> vec2f {
  let scale = max(params.resolution.x / 1440.0, params.resolution.y / 900.0);
  return (uv - 0.5) * params.resolution / scale + vec2f(720.0, 450.0);
}

fn tilt(p: vec2f) -> vec2f {
  let angle = radians(14.0);
  let q = p - vec2f(720.0, 450.0);
  return vec2f(
    cos(angle) * q.x - sin(angle) * q.y,
    sin(angle) * q.x + cos(angle) * q.y,
  ) + vec2f(720.0, 450.0);
}

@fragment
fn fs_main(@location(0) uv: vec2f) -> @location(0) vec4f {
  let t = params.time;
  let p = viewBox(uv);
  let fromMouse = p - viewBox(params.mouse);
  let reach = fromMouse / vec2f(360.0, 260.0);
  let glow = params.cursor * exp(-dot(reach, reach));
  // Sampling nearer the pointer makes the folds swell gently around it.
  let q = tilt(p - fromMouse * 0.22 * glow);
  let x = q.x;

  var color = mix(NIGHT, DEEP, smoothstep(0.0, 0.45, p.y / 900.0));
  color = mix(color, NIGHT, smoothstep(0.45, 0.8, p.y / 900.0));
  color = mix(color, VOID, smoothstep(0.8, 1.0, p.y / 900.0));

  let body = wave(x, 640.0, 0.07, 72.0, 0.4, t);
  color = mix(color, mix(VIOLET, PLUM, span(x)), band(q.y - body, 130.0) * 0.6 * span(x));

  let upper = wave(x, 205.0, 0.02, 72.0, 2.1, t * 0.8);
  color = mix(color, mix(MAGENTA, LAVENDER, span(x)), band(q.y - upper, 62.0) * 0.36 * span(x));

  let shade = wave(x, 405.0, 0.03, 85.0, 1.2, t * 0.9);
  color = mix(color, NIGHT, band(q.y - shade, 80.0) * 0.6 * span(x));

  let main = wave(x, 575.0, 0.08, 90.0, 0.9, t);
  let sweep = 0.5 + 0.5 * sin(x * 0.0035 - t * 0.21);
  let silk = mix(MAGENTA, LILAC, sweep * span(x));
  color = mix(color, silk, band(q.y - main, 74.0) * 0.72 * span(x));
  color = mix(color, LAVENDER, band(q.y - main + 14.0, 30.0) * 0.45 * span(x));

  let highlight = main - 38.0 + 8.0 * sin(x * 0.009 + t * 0.34);
  color = mix(color, PEARL, band(q.y - highlight, 7.0) * 0.55 * span(x));

  let lower = wave(x, 835.0, 0.02, 63.0, 3.3, t * 0.7);
  color = mix(color, PLUM, band(q.y - lower, 48.0) * 0.38 * span(x));

  let ribbons = max(
    band(q.y - main, 90.0),
    max(band(q.y - upper, 70.0) * 0.6, band(q.y - body, 110.0) * 0.4),
  );
  // Strongest on the ribbons, faint between them so the glide reads across folds.
  // Held back behind the headline and subhead so white text stays crisp.
  let copy = length((p - vec2f(720.0, 280.0)) / vec2f(520.0, 240.0));
  let hush = mix(0.25, 1.0, smoothstep(0.7, 1.3, copy));
  color += LILAC * glow * mix(0.22, 1.0, ribbons) * hush * 0.32;

  let top = length((p - vec2f(720.0, 230.0)) / vec2f(560.0, 230.0));
  color = mix(color, VOID, 0.72 * (1.0 - smoothstep(0.0, 1.0, top)));
  color = mix(color, VOID, smoothstep(560.0, 900.0, p.y));
  let edge = length((p - vec2f(720.0, 450.0)) / vec2f(1080.0, 675.0));
  color = mix(color, VOID, 0.85 * smoothstep(0.6, 1.0, edge));

  let fade = smoothstep(0.0, 0.14, uv.y) * (1.0 - smoothstep(0.82, 0.99, uv.y));
  color = mix(VOID, color, fade);

  let grain = hash(floor(uv * params.resolution)) - 0.5;
  color += grain * 0.035 * fade;

  return vec4f(color, 1.0);
}
