import { describe, expect, it } from 'vitest';
import { hexToOklch } from '../../core/color.ts';
import { generatorShader } from '../../core/render/shader.ts';
import { warpUniforms } from '../../core/render/warp.ts';
import { generatorFor, normalizeData, sunsetFormat, sunsetSettings, SUNSET_TYPES, type SunsetData } from './design.ts';
import { addStop, evenSpacing, removeStop, reverseStops, updateStop, widestGap } from './edit.ts';
import { presetsFor, SUNSET_PRESETS } from './presets.ts';
import { blobLayout, blobValue } from './types/blobs.ts';
import { classicFromKnob, classicKnob, classicT, type ClassicValues } from './types/classic.ts';

const hex = (h: string) => hexToOklch(h)!;

const threeColours = (): SunsetData =>
  normalizeData({
    palette: [
      { id: 'c1', color: hex('#112233') },
      { id: 'c2', color: hex('#FF8800') },
      { id: 'c3', color: hex('#FFEECC') },
    ],
    points: [
      { id: 'p1', x: 0.2, y: 0.2, spread: 1, colorId: 'c1' },
      { id: 'p2', x: 0.8, y: 0.8, spread: 1, colorId: 'c1' },
    ],
    stops: [
      { id: 's1', position: 0, colorId: 'c1', opacity: 1 },
      { id: 's2', position: 0.5, colorId: 'c2', opacity: 0.5 },
      { id: 's3', position: 1, colorId: 'c3', opacity: 1 },
    ],
  });

describe('gradient stops', () => {
  it('adds a stop with a chosen colour, kept in order, with the neighbours’ opacity', () => {
    const result = addStop(threeColours(), 0.25, 'c3')!;
    expect(result.stopId).toBe('s4');
    expect(result.data.stops.map((s) => s.id)).toEqual(['s1', 's4', 's2', 's3']);
    expect(result.data.stops[1]).toMatchObject({ position: 0.25, colorId: 'c3', opacity: 0.75 });
  });

  it('a stop added without a colour takes the colour the bar has there', () => {
    const data = threeColours();
    const result = addStop(data, 0.75)!;
    expect(result.data.palette).toHaveLength(4);
    const stop = result.data.stops.find((s) => s.id === result.stopId)!;
    expect(stop.colorId).toBe('c4');
  });

  it('moves, fades and recolours a stop, and drops a colour nothing uses any more', () => {
    let data = updateStop(threeColours(), 's2', { position: 0.9, opacity: 2 });
    expect(data.stops.map((s) => s.id)).toEqual(['s1', 's2', 's3']);
    expect(data.stops[1]).toMatchObject({ position: 0.9, opacity: 1 });
    data = updateStop(data, 's2', { colorId: 'c3' });
    expect(data.palette.map((c) => c.id)).toEqual(['c1', 'c3']);
    expect(updateStop(data, 's2', { colorId: 'missing' })).toBe(data);
  });

  it('removes stops but never below two', () => {
    let data = removeStop(threeColours(), 's2');
    expect(data.stops.map((s) => s.id)).toEqual(['s1', 's3']);
    expect(data.palette.map((c) => c.id)).toEqual(['c1', 'c3']);
    data = removeStop(data, 's1');
    expect(data.stops).toHaveLength(2);
  });

  it('spaces evenly and reverses', () => {
    const data = updateStop(threeColours(), 's2', { position: 0.1 });
    expect(evenSpacing(data).stops.map((s) => s.position)).toEqual([0, 0.5, 1]);
    const reversed = reverseStops(data);
    expect(reversed.stops.map((s) => [s.id, s.position])).toEqual([
      ['s3', 0],
      ['s2', 0.9],
      ['s1', 1],
    ]);
    expect(reverseStops(reversed).stops).toEqual(data.stops);
  });

  it('finds the widest gap', () => {
    expect(widestGap([{ position: 0 }, { position: 0.2 }, { position: 1 }])).toBe(0.6);
    expect(widestGap([{ position: 0.6 }, { position: 1 }])).toBe(0);
    expect(widestGap([])).toBe(0.5);
  });
});

describe('Classic', () => {
  const base: ClassicValues = {
    ...sunsetSettings.defaults(),
    classicShape: 'linear',
    classicAngle: 180,
    classicScale: 1,
    classicCenterX: 0.5,
    classicCenterY: 0.5,
  } as ClassicValues;
  const ratio = { w: 4, h: 5 };

  it('a linear gradient at 180° runs from the top edge to the bottom edge', () => {
    expect(classicT(base, { x: 0.5, y: 0 }, ratio)).toBeCloseTo(0, 5);
    expect(classicT(base, { x: 0.3, y: 0.5 }, ratio)).toBeCloseTo(0.5, 5);
    expect(classicT(base, { x: 0.5, y: 1 }, ratio)).toBeCloseTo(1, 5);
  });

  it('dragging the knob back to where it sits gives the same angle and size', () => {
    for (const shape of ['linear', 'radial', 'diamond'] as const) {
      for (const [angle, scale] of [
        [180, 1],
        [37.5, 0.6],
        [300, 2.2],
      ]) {
        const values = { ...base, classicShape: shape, classicAngle: angle, classicScale: scale };
        const knob = classicKnob(values, ratio);
        const back = classicFromKnob(values, knob, ratio);
        expect(back.classicAngle).toBeCloseTo(angle, 1);
        expect(back.classicScale).toBeCloseTo(scale, 2);
      }
    }
  });

  it('a conic knob changes the angle only', () => {
    const values = { ...base, classicShape: 'conic', classicScale: 1.7 };
    expect(classicFromKnob(values, { x: 0.9, y: 0.5 }, ratio)).toEqual({ classicAngle: 90, classicScale: 1.7 });
  });
});

describe('Blobs', () => {
  it('the same seed and variation give the same blobs; another variation moves them', () => {
    expect(blobLayout(42, 3)).toEqual(blobLayout(42, 3));
    expect(blobLayout(42, 4)).not.toEqual(blobLayout(42, 3));
    for (const b of blobLayout(42, 3)) {
      expect(b.x).toBeGreaterThanOrEqual(0.08);
      expect(b.x).toBeLessThanOrEqual(0.92);
      expect(b.level).toBeGreaterThan(0.4);
      expect(b.level).toBeLessThanOrEqual(1);
    }
  });

  it('the background shows far from the blobs, the blob level at its middle', () => {
    const blob = { x: 0.5, y: 0.5, radius: 0.3, level: 0.8 };
    expect(blobValue([blob], 1, 0.5, { x: 0.5, y: 0.5 }, [1, 1])).toBeCloseTo(0.8, 1);
    expect(blobValue([blob], 1, 0.5, { x: 0, y: 0 }, [1, 1])).toBeLessThan(0.01);
  });
});

describe('Sunset types and warp', () => {
  it('every type has a warped generator with a complete shader', () => {
    for (const { value } of SUNSET_TYPES) {
      const generator = generatorFor(value);
      expect(generator.id.endsWith('+warp')).toBe(true);
      const source = generatorShader(generator, true);
      expect(source).toContain('pd_warp(uv)');
      expect(source).toContain('void main()');
      expect(source).not.toMatch(/fract\s*\(\s*sin/);
    }
  });

  it('warp only moves the picture while it is switched on', () => {
    const values = sunsetSettings.defaults();
    expect(warpUniforms({ ...values, warp: false }).u_warpAmount).toBe(0);
    expect(warpUniforms({ ...values, warp: true, warpAmount: 0.4 }).u_warpAmount).toBeCloseTo(0.2);
    expect(warpUniforms({ ...values, warp: true, warpAngle: 90 }).u_warpDir).toEqual([1, expect.closeTo(0, 6)]);
  });

  it('settings show only for their type, and “Shuffle everything” leaves the type alone', () => {
    const values = sunsetSettings.defaults();
    expect(sunsetSettings.isVisible('softness', { ...values, type: 'freeform' })).toBe(true);
    expect(sunsetSettings.isVisible('softness', { ...values, type: 'flow' })).toBe(false);
    // Angle needs two things at once: the Classic type and a shape that has an angle.
    expect(sunsetSettings.isVisible('classicAngle', { ...values, type: 'classic', classicShape: 'conic' })).toBe(true);
    expect(sunsetSettings.isVisible('classicAngle', { ...values, type: 'classic', classicShape: 'radial' })).toBe(false);
    expect(sunsetSettings.isVisible('classicAngle', { ...values, type: 'flow', classicShape: 'conic' })).toBe(false);
    expect(sunsetSettings.get('type')!.shuffleAlone).toBe(true);
  });
});

describe('presets', () => {
  it('every type in the picker has presets, with unique ids', () => {
    for (const { value } of SUNSET_TYPES) expect(presetsFor(value).length).toBeGreaterThan(0);
    const ids = SUNSET_PRESETS.map((p) => p.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('every preset survives saving and opening unchanged', () => {
    for (const preset of SUNSET_PRESETS) {
      const stored = JSON.parse(JSON.stringify(preset.design));
      expect(sunsetFormat.parse(stored)).toEqual(preset.design);
      expect(preset.design.data.stops.length).toBeGreaterThanOrEqual(2);
    }
  });
});
