import { describe, expect, it } from 'vitest';
import { hexToOklch, oklchToHex } from '../../core/color.ts';
import { mulberry32 } from '../../core/render/random.ts';
import { colourLock, defaultData, MAX_COLOURS, normalizeData, pointLock, resolvePoints, sunsetFormat, sunsetScene, type SunsetData } from './design.ts';
import {
  addPoint,
  applyColours,
  canRemoveColour,
  colourAt,
  emptiestSpot,
  nextId,
  removeColour,
  removePoint,
  resetSectionData,
  sectionLockKeys,
  setColour,
  updatePoint,
} from './edit.ts';
import { shuffleSunsetData } from './shuffle.ts';

const hex = (h: string) => hexToOklch(h)!;
const RATIO = { w: 4, h: 5 };

/** A version 1 design exactly as step 1.2 stores it. Keep this text unchanged: it proves old designs still open. */
const SUNSET_V1_JSON = `{
  "tool": "sunset", "version": 1, "seed": 1234, "ratio": { "w": 9, "h": 16 },
  "settings": { "softness": 0.3, "grain": true, "grainAmount": 0.4 },
  "data": {
    "palette": [
      { "id": "c1", "color": { "l": 0.3, "c": 0.12, "h": 300, "alpha": 1 } },
      { "id": "c2", "color": { "l": 0.8, "c": 0.15, "h": 70, "alpha": 1 } }
    ],
    "points": [
      { "id": "p1", "x": 0.2, "y": 0.1, "spread": 1, "colorId": "c1" },
      { "id": "p2", "x": 0.8, "y": 0.9, "spread": 2.5, "colorId": "c2" },
      { "id": "p3", "x": 0.5, "y": 0.5, "spread": 0.5, "colorId": "c1" }
    ]
  }
}`;

/** A version 2 design exactly as step 1.3 stores it (Flow with grain and blur). Keep this text unchanged. */
const SUNSET_V2_JSON = `{
  "tool": "sunset", "version": 2, "seed": 77, "ratio": { "w": 4, "h": 5 },
  "settings": { "type": "flow", "flowScale": 1.4, "grain": true, "grainAmount": 0.2, "grainSize": 2, "grainColor": true,
    "blur": true, "blurAmount": 0.1, "vignette": false, "vignetteStrength": 0.35, "vignetteSize": 0.5, "softness": 0.5 },
  "data": {
    "palette": [
      { "id": "c1", "color": { "l": 0.2, "c": 0.1, "h": 280, "alpha": 1 } },
      { "id": "c2", "color": { "l": 0.85, "c": 0.12, "h": 80, "alpha": 1 } }
    ],
    "points": [
      { "id": "p1", "x": 0.2, "y": 0.2, "spread": 1, "colorId": "c1" },
      { "id": "p2", "x": 0.8, "y": 0.8, "spread": 1, "colorId": "c2" }
    ],
    "stops": [
      { "id": "s1", "position": 0, "colorId": "c1", "opacity": 1 },
      { "id": "s2", "position": 1, "colorId": "c2", "opacity": 0.8 }
    ]
  }
}`;

describe('Sunset design format', () => {
  it('opens a stored version 2 design with the new effects off, so it looks as before', () => {
    const design = sunsetFormat.parse(JSON.parse(SUNSET_V2_JSON));
    expect(design.version).toBe(3);
    const s = design.settings;
    expect([s.type, s.flowScale, s.grain, s.grainAmount, s.grainSize, s.grainColor, s.blur, s.blurAmount]).toEqual(['flow', 1.4, true, 0.2, 2, true, true, 0.1]);
    // Version 3 added halftone, iridescence, the grain cover, dither and adjustments.
    expect([s.halftone, s.iridescence, s.grainScope, s.dither]).toEqual([false, false, 'image', true]);
    expect([s.adjustHue, s.adjustSaturation, s.adjustContrast, s.adjustBrightness]).toEqual([0, 0, 0, 0]);
    expect(design.data.stops[1].opacity).toBe(0.8);
    // The same effects draw as in version 2: blur, then grain over everything.
    const scene = sunsetScene(design, 'full');
    expect(scene.effects?.filter((e) => e.enabled(scene.input.settings)).map((e) => e.id)).toEqual(['blur', 'grain']);
    expect(scene.dither).toBe(true);
  });

  it('keeps every new effect setting through a save and reopen', () => {
    const base = sunsetFormat.create({ seed: 5 });
    const settings = {
      ...base.settings,
      halftone: true,
      halftoneMode: 'print',
      halftoneShape: 'line',
      halftoneSize: 3.2,
      iridescence: true,
      iridescenceHue: 90,
      grainScope: 'background',
      dither: false,
      adjustHue: -40,
      adjustContrast: 0.3,
    };
    const reopened = sunsetFormat.parse(JSON.parse(JSON.stringify({ ...base, settings })));
    expect(reopened.settings).toEqual(settings);
    const scene = sunsetScene(reopened, 'full');
    expect(scene.dither).toBe(false);
    expect(scene.effects?.filter((e) => e.enabled(scene.input.settings)).map((e) => e.id)).toEqual(['adjust', 'iridescence', 'grain-background', 'halftone']);
  });

  it('opens a stored version 1 design', () => {
    const design = sunsetFormat.parse(JSON.parse(SUNSET_V1_JSON));
    expect(design.version).toBe(sunsetFormat.version);
    expect(design.ratio).toEqual({ w: 9, h: 16 });
    expect(design.settings.softness).toBe(0.3);
    expect(design.data.palette.map((c) => c.id)).toEqual(['c1', 'c2']);
    expect(design.data.points).toHaveLength(3);
    expect(design.data.points[2].colorId).toBe('c1');
    // Version 2 added the gradient stops: one per palette colour, evenly spaced.
    expect(design.data.stops).toEqual([
      { id: 's1', position: 0, colorId: 'c1', opacity: 1 },
      { id: 's2', position: 1, colorId: 'c2', opacity: 1 },
    ]);
    expect(design.settings.type).toBe('freeform');
    expect(design.settings.warp).toBe(false);
  });

  it('a new design has one point per Sunset colour', () => {
    const design = sunsetFormat.create({ seed: 1 });
    expect(design.tool).toBe('sunset');
    expect(design.data.palette.map((c) => oklchToHex(c.color))).toEqual(['#5b2a86', '#c2187a', '#f25c54', '#f7931e', '#ffc93c']);
    expect(design.data.points.map((p) => p.colorId)).toEqual(design.data.palette.map((c) => c.id));
  });

  it('survives a JSON round trip unchanged', () => {
    const design = sunsetFormat.create({ seed: 7, ratio: { w: 16, h: 9 } });
    expect(sunsetFormat.parse(JSON.parse(JSON.stringify(design)))).toEqual(design);
  });

  it('repairs damaged data instead of failing', () => {
    const data = normalizeData({
      palette: [{ id: 'c1', color: { l: 2, c: -1, h: 400, alpha: 1 } }, { id: 'c1', color: hex('#fff') }, { id: 'bad id!', color: hex('#000') }, 'x'],
      points: [
        { id: 'p1', x: 5, y: -1, spread: 99, colorId: 'missing' },
        { id: 'p1', x: 0.5, y: 0.5, spread: 1, colorId: 'c1' },
        { id: 'p2', x: 'a', y: 0.5 },
      ],
    });
    expect(data.palette).toEqual([{ id: 'c1', color: { l: 1, c: 0, h: 40, alpha: 1 } }]);
    expect(data.points[0]).toEqual({ id: 'p1', x: 1, y: 0, spread: 3, colorId: 'c1' });
    // Too few points to blend: one more is added.
    expect(data.points).toHaveLength(2);
    expect(normalizeData(null)).toEqual(defaultData());
    expect(normalizeData({ palette: [] })).toEqual(defaultData());
  });

  it('draws Soft cells with each point in its palette colour', () => {
    const design = sunsetFormat.parse(JSON.parse(SUNSET_V1_JSON));
    const scene = sunsetScene(design, 'full');
    expect(scene.generator.id).toBe('freeform-soft-cells+warp');
    const points = resolvePoints(design.data);
    expect(points[2].color).toEqual(design.data.palette[0].color);
    expect((scene.input.data as { points: unknown }).points).toEqual(points);
  });
});

describe('Sunset palette and point edits', () => {
  const data = defaultData();

  it('makes ids that are never reused', () => {
    expect(nextId('p', ['p1', 'p7', 'c9', 'px'])).toBe('p8');
    expect(nextId('c', [])).toBe('c1');
  });

  it('adds a point with its own colour, up to eight points', () => {
    const added = addPoint(data, { x: 0.5, y: 0.3 }, hex('#00ff00'))!;
    expect(added.pointId).toBe('p6');
    expect(added.data.palette).toHaveLength(6);
    expect(added.data.points.at(-1)).toMatchObject({ x: 0.5, y: 0.3, spread: 1, colorId: 'c6' });
    let full: SunsetData = data;
    for (let i = 0; i < 3; i++) full = addPoint(full, { x: 0.1 * i, y: 0.5 }, hex('#123456'))!.data;
    expect(full.points).toHaveLength(8);
    expect(addPoint(full, { x: 0.5, y: 0.5 }, hex('#ffffff'))).toBeNull();
  });

  it('a new point takes the colour already there', () => {
    const at = colourAt(data, data.points[0], 0, RATIO);
    expect(oklchToHex(at)).toBe(oklchToHex(data.palette[0].color));
    const between = colourAt(data, { x: 0.5, y: 0.4 }, 0.5, RATIO);
    expect(between.l).toBeGreaterThanOrEqual(Math.min(...data.palette.map((c) => c.color.l)) - 1e-9);
  });

  it('reuses the closest colour when the palette is full', () => {
    const palette = Array.from({ length: MAX_COLOURS }, (_, i) => ({ id: `c${i + 1}`, color: hex(i === 3 ? '#ff0000' : '#000000') }));
    const full: SunsetData = { palette, points: data.points.slice(0, 2), stops: data.stops.slice(0, 2) };
    const added = addPoint(full, { x: 0.5, y: 0.5 }, hex('#ee1111'))!;
    expect(added.data.palette).toHaveLength(MAX_COLOURS);
    expect(added.data.points.at(-1)!.colorId).toBe('c4');
  });

  it('removes a point and its colour, but keeps at least two points', () => {
    // The default gradient stops use every colour, so the colour stays while a stop uses it.
    expect(removePoint(data, 'p2').palette).toHaveLength(5);
    const fewer = removePoint({ ...data, stops: data.stops.filter((s) => s.colorId !== 'c2') }, 'p2');
    expect(fewer.points.map((p) => p.id)).toEqual(['p1', 'p3', 'p4', 'p5']);
    expect(fewer.palette.map((c) => c.id)).toEqual(['c1', 'c3', 'c4', 'c5']);
    let two: SunsetData = data;
    for (const id of ['p1', 'p2', 'p3']) two = removePoint(two, id);
    expect(two.points).toHaveLength(2);
    expect(removePoint(two, 'p4')).toBe(two);
  });

  it('keeps a shared colour when one of its points goes', () => {
    const shared: SunsetData = { ...data, points: data.points.map((p) => (p.id === 'p2' ? { ...p, colorId: 'c1' } : p)) };
    expect(removePoint(shared, 'p1').palette.map((c) => c.id)).toContain('c1');
  });

  it('removes a colour with its points and stops', () => {
    const without = removeColour(data, 'c3');
    expect(without.points.map((p) => p.id)).toEqual(['p1', 'p2', 'p4', 'p5']);
    expect(without.stops.map((s) => s.id)).toEqual(['s1', 's2', 's4', 's5']);
    // Two points and two stops always stay: the last ones switch to the closest other colour.
    const two: SunsetData = { palette: data.palette.slice(0, 2), points: data.points.slice(0, 2), stops: data.stops.slice(0, 2) };
    expect(canRemoveColour(two, 'c1')).toBe(true);
    const one = removeColour(two, 'c1');
    expect(one.palette.map((c) => c.id)).toEqual(['c2']);
    expect(one.points.map((p) => p.colorId)).toEqual(['c2', 'c2']);
    expect(one.stops.map((s) => s.colorId)).toEqual(['c2', 'c2']);
    expect(canRemoveColour(one, 'c2')).toBe(false);
    expect(removeColour(one, 'c2')).toBe(one);
  });

  it('moves points and changes spread within range, and reports no change', () => {
    const moved = updatePoint(data, 'p1', { x: 1.4, spread: 0.1 });
    expect(moved.points[0]).toMatchObject({ x: 1, spread: 0.25 });
    expect(updatePoint(data, 'p1', { x: data.points[0].x })).toBe(data);
    expect(setColour(data, 'c1', data.palette[0].color)).toBe(data);
    expect(setColour(data, 'c1', hex('#ffffff')).palette[0].color).toEqual(hex('#ffffff'));
  });

  it('applies a palette: locked colours stay, extras get points, leftovers go', () => {
    const three = ['#111111', '#777777', '#eeeeee'].map(hex);
    const fewer = applyColours(data, three, new Set(['c2']), RATIO);
    expect(fewer.palette.map((c) => c.id)).toEqual(['c1', 'c2', 'c3']);
    expect(fewer.palette[1].color).toBe(data.palette[1].color);
    expect(fewer.palette[0].color).toEqual(three[0]);
    expect(fewer.palette[2].color).toEqual(three[2]);
    // Points 4 and 5 lost their colours and took remaining ones; no point was removed.
    expect(fewer.points).toHaveLength(5);
    expect(fewer.palette.map((c) => c.id)).toContain(fewer.points[4].colorId);

    // A palette saved from this design comes back unchanged, even with a colour locked.
    const same = applyColours(data, data.palette.map((c) => c.color), new Set(['c3']), RATIO);
    expect(same).toEqual(data);

    const seven = ['#100000', '#200000', '#300000', '#400000', '#500000', '#600000', '#700000'].map(hex);
    const more = applyColours(data, seven, new Set(), RATIO);
    expect(more.palette).toHaveLength(7);
    expect(more.points).toHaveLength(7);
    expect(more.points.slice(5).map((p) => p.colorId)).toEqual(['c6', 'c7']);
    // Extra colours also get a stop each, in the widest gaps of the bar.
    expect(more.stops).toHaveLength(7);
    expect(more.stops.map((s) => s.colorId)).toEqual(expect.arrayContaining(['c6', 'c7']));
    expect(more.stops.map((s) => s.position)).toEqual([...more.stops.map((s) => s.position)].sort((a, b) => a - b));
  });

  it('places extra points in empty space', () => {
    const spot = emptiestSpot([{ x: 0.1, y: 0.1 }, { x: 0.9, y: 0.9 }], { w: 1, h: 1 });
    expect(Math.hypot(spot.x - 0.1, spot.y - 0.1)).toBeGreaterThan(0.5);
  });

  it('resets colours or layout on their own', () => {
    const changed = setColour(updatePoint(data, 'p1', { x: 0.9, spread: 2 }), 'c1', hex('#00ff00'));
    const colours = resetSectionData('colours', changed, RATIO);
    expect(colours.palette).toEqual(data.palette);
    expect(colours.stops).toEqual(data.stops);
    expect(colours.points[0].x).toBe(0.9);
    const shape = resetSectionData('shape', changed, RATIO);
    expect(shape.points).toEqual(data.points);
    expect(shape.palette[0].color).toEqual(hex('#00ff00'));
  });

  it('lists the lock keys of a section', () => {
    expect(sectionLockKeys('colours', data, { colour: colourLock, point: pointLock })).toEqual(['colour:c1', 'colour:c2', 'colour:c3', 'colour:c4', 'colour:c5']);
    expect(sectionLockKeys('shape', data, { colour: colourLock, point: pointLock })[0]).toBe('point:p1');
    expect(sectionLockKeys('effects', data, { colour: colourLock, point: pointLock })).toEqual([]);
  });
});

describe('Sunset shuffle', () => {
  const data = defaultData();
  const options = (scope: string, locks: string[], seed = 1, amount = 1) => ({ scope, locks, random: mulberry32(seed), amount, ratio: RATIO });

  it('never changes locked colours or points', () => {
    for (let seed = 1; seed < 15; seed++) {
      const locks = [colourLock('c2'), colourLock('c5'), pointLock('p1'), pointLock('p4')];
      const out = shuffleSunsetData(data, options('all', locks, seed));
      expect(out.palette[1]).toEqual(data.palette[1]);
      expect(out.palette[4]).toEqual(data.palette[4]);
      expect(out.points[0]).toEqual(data.points[0]);
      expect(out.points[3]).toEqual(data.points[3]);
      expect(out.palette[0]).not.toEqual(data.palette[0]);
      expect(out.points[1]).not.toEqual(data.points[1]);
    }
  });

  it('keeps to its scope', () => {
    const colours = shuffleSunsetData(data, options('colours', []));
    expect(colours.points).toBe(data.points);
    expect(colours.palette).not.toEqual(data.palette);
    const shape = shuffleSunsetData(data, options('shape', []));
    expect(shape.palette).toBe(data.palette);
    expect(shuffleSunsetData(data, options('effects', []))).toBe(data);
  });

  it('gives back the same data when everything is locked', () => {
    const all = [...data.palette.map((c) => colourLock(c.id)), ...data.points.map((p) => pointLock(p.id))];
    expect(shuffleSunsetData(data, options('all', all))).toBe(data);
  });

  it('a nudge moves less than a wild shuffle', () => {
    const moved = (amount: number) => {
      const out = shuffleSunsetData(data, options('shape', [], 5, amount));
      return out.points.reduce((sum, p, i) => sum + Math.hypot(p.x - data.points[i].x, p.y - data.points[i].y), 0);
    };
    expect(moved(0.1)).toBeLessThan(moved(1) * 0.2);
  });

  it('is the same for the same random numbers', () => {
    expect(shuffleSunsetData(data, options('all', [], 3))).toEqual(shuffleSunsetData(data, options('all', [], 3)));
  });
});
