/**
 * The generator interface and the effects stack (engine rules 4, 5 and 7).
 *
 * A generator draws the picture; effects change it afterwards, one pass at a time. Both are written as
 * GLSL snippets that the engine wraps into complete shaders (see shader.ts), so every generator and effect
 * gets the same helpers: canvas-relative coordinates, time and loop length, seed, noise and colour maths.
 */
import type { Oklch } from '../color.ts';
import type { AnySetting, SettingValues } from '../settings.ts';
import type { GradientStop } from './gradient.ts';

/** Size and time of the picture being drawn. All sizes inside generators and effects derive from this. */
export interface FrameInfo {
  /** Full picture size in pixels (the whole export, not one tile). */
  readonly width: number;
  readonly height: number;
  /** The distance unit in pixels: the shorter side. A circle of radius 0.5 just fits the canvas. */
  readonly unit: number;
  /** Seconds. Phase 1 always renders at 0. */
  readonly time: number;
  /** Loop length in seconds. Moving noise repeats exactly after this. */
  readonly loop: number;
}

export type UniformValue = number | boolean | readonly number[] | Float32Array | Int32Array | Uint32Array;
export type Uniforms = Readonly<Record<string, UniformValue>>;

/** Data sent to the GPU as a texture of RGBA floats, read in GLSL with texelFetch. */
export interface DataTexture {
  readonly width: number;
  readonly height: number;
  /** width × height × 4 floats. */
  readonly data: Float32Array;
}

/** What a generator draws from: the design's settings (quality limits applied), its data and its seed. */
export interface GeneratorInput<V extends SettingValues = SettingValues, Data = unknown> {
  readonly settings: V;
  readonly data: Data;
  readonly seed: number;
}

/** A draggable marker on the canvas (the on-canvas editor arrives in step 1.2). Positions are 0–1. */
export interface Handle {
  readonly id: string;
  readonly kind: 'point' | 'center' | 'direction';
  readonly x: number;
  readonly y: number;
  readonly color?: Oklch;
}

interface GeneratorBase<V extends SettingValues, Data> {
  /** Stable id, also used to cache the compiled shader. */
  readonly id: string;
  readonly label: string;
  /** Ids of the tool's settings this generator uses; the interface shows only these. */
  readonly settings: readonly string[];
  /**
   * GLSL. Direct colour: defines `vec4 pd_generate(vec2 uv)` returning linear sRGB and alpha (not
   * premultiplied). Gradient map: defines `float pd_value(vec2 uv)` returning 0–1. `uv` is 0–1 across the
   * canvas with (0, 0) at the top left.
   */
  readonly glsl: string;
  readonly uniforms?: (input: GeneratorInput<V, Data>, frame: FrameInfo) => Uniforms;
  readonly textures?: (input: GeneratorInput<V, Data>, frame: FrameInfo) => Readonly<Record<string, DataTexture>>;
  readonly handles?: (input: GeneratorInput<V, Data>) => readonly Handle[];
  /** Settings and data for the small picture in the type picker. Defaults to the current design. */
  readonly thumbnail?: (input: GeneratorInput<V, Data>) => GeneratorInput<V, Data>;
}

/** Direct colour: Classic, Freeform, later True mesh. */
export interface DirectGenerator<V extends SettingValues = SettingValues, Data = unknown> extends GeneratorBase<V, Data> {
  readonly kind: 'direct';
}

/** Value through the gradient map: Blobs, Flow. */
export interface MapGenerator<V extends SettingValues = SettingValues, Data = unknown> extends GeneratorBase<V, Data> {
  readonly kind: 'map';
  /** The gradient map's stops; the engine blends them in OKLCH into a lookup table. */
  readonly gradientMap: (input: GeneratorInput<V, Data>) => readonly GradientStop[];
}

export type Generator<V extends SettingValues = SettingValues, Data = unknown> = DirectGenerator<V, Data> | MapGenerator<V, Data>;

/** One shader pass of an effect. */
export interface EffectPass {
  readonly id: string;
  /**
   * GLSL defining `vec4 pd_effect()`, returning linear premultiplied colour. Read the previous result
   * with `pd_input(ivec2 offset)` (offset in pixels from the current pixel).
   */
  readonly glsl: string;
  readonly uniforms?: (settings: SettingValues, frame: FrameInfo) => Uniforms;
}

/**
 * An effect in the stack. Effects are shared by all tools: each declares its own settings, and a tool
 * adds them to its settings definition with `...effect.settings('effects')`.
 */
export interface Effect {
  readonly id: string;
  readonly label: string;
  /** The effect's settings, placed in the given section of the tool's definition. */
  readonly settings: (section: string) => readonly AnySetting[];
  readonly enabled: (settings: SettingValues) => boolean;
  readonly passes: readonly EffectPass[];
  /**
   * How many pixels beyond a pixel the effect reads, in total over its passes. Tiled exports render each
   * tile this much larger so the seams are invisible. Leave out for effects that read only their own pixel.
   */
  readonly margin?: (settings: SettingValues, frame: FrameInfo) => number;
}

/** Everything needed to draw one picture at any size. */
export interface Scene<V extends SettingValues = SettingValues, Data = unknown> {
  readonly generator: Generator<V, Data>;
  readonly input: GeneratorInput<V, Data>;
  /** Effects in stack order. Disabled ones are skipped. */
  readonly effects?: readonly Effect[];
  /** Seconds; default 0 (phase 1 holds time still). */
  readonly time?: number;
  /** Loop length in seconds; default 8. */
  readonly loop?: number;
  /** Subtle dither against banding in the last pass (engine rule 9); default on. Draw options can override it. */
  readonly dither?: boolean;
}

export function defineGenerator<V extends SettingValues, Data>(generator: Generator<V, Data>): Generator<V, Data> {
  return generator;
}

export function defineEffect(effect: Effect): Effect {
  return effect;
}
