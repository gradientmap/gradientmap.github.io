/**
 * Colour maths for shaders, matching src/core/color.ts (OKLab by Björn Ottosson).
 * Inside the engine, colours travel as linear sRGB with premultiplied alpha. Generators that blend
 * colours do it in OKLCH or OKLab and convert with these functions (engine rule 9).
 */
export const COLOR_GLSL = /* glsl */ `
vec3 pd_oklabToLinear(vec3 lab) {
  float l = lab.x + 0.3963377774 * lab.y + 0.2158037573 * lab.z;
  float m = lab.x - 0.1055613458 * lab.y - 0.0638541728 * lab.z;
  float s = lab.x - 0.0894841775 * lab.y - 1.291485548 * lab.z;
  l = l * l * l; m = m * m * m; s = s * s * s;
  return vec3(
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s);
}

vec3 pd_linearToOklab(vec3 c) {
  float l = 0.4122214708 * c.r + 0.5363325363 * c.g + 0.0514459929 * c.b;
  float m = 0.2119034982 * c.r + 0.6806995451 * c.g + 0.1073969566 * c.b;
  float s = 0.0883024619 * c.r + 0.2817188376 * c.g + 0.6299787005 * c.b;
  l = sign(l) * pow(abs(l), 1.0 / 3.0);
  m = sign(m) * pow(abs(m), 1.0 / 3.0);
  s = sign(s) * pow(abs(s), 1.0 / 3.0);
  return vec3(
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s);
}

// OKLCH (l 0–1, c, h in degrees) to OKLab.
vec3 pd_oklchToOklab(vec3 lch) {
  float h = radians(lch.z);
  return vec3(lch.x, lch.y * cos(h), lch.y * sin(h));
}

// Blends two OKLCH colours (xyz = l, c, h in degrees; w = alpha), the short way round the hue circle.
vec4 pd_mixOklch(vec4 a, vec4 b, float t) {
  if (a.y < 1e-3) a.z = b.z;
  if (b.y < 1e-3) b.z = a.z;
  float dh = b.z - a.z;
  dh -= 360.0 * floor((dh + 180.0) / 360.0);
  return vec4(mix(a.x, b.x, t), mix(a.y, b.y, t), a.z + dh * t, mix(a.w, b.w, t));
}

bool pd_inGamut(vec3 c) { return all(greaterThanEqual(c, vec3(-1e-4))) && all(lessThanEqual(c, vec3(1.0 + 1e-4))); }

// OKLab to linear sRGB, lowering chroma (keeping lightness and hue) when a screen cannot show it.
vec3 pd_oklabToLinearInGamut(vec3 lab) {
  vec3 c = pd_oklabToLinear(lab);
  if (pd_inGamut(c)) return c;
  float L = clamp(lab.x, 0.0, 1.0);
  float lo = 0.0, hi = 1.0;
  for (int i = 0; i < 14; i++) {
    float mid = 0.5 * (lo + hi);
    if (pd_inGamut(pd_oklabToLinear(vec3(L, lab.yz * mid)))) lo = mid; else hi = mid;
  }
  return clamp(pd_oklabToLinear(vec3(L, lab.yz * lo)), 0.0, 1.0);
}

vec3 pd_srgbEncode(vec3 c) {
  c = clamp(c, 0.0, 1.0);
  return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
}

vec3 pd_srgbDecode(vec3 c) {
  return mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(0.04045, c));
}
`;
