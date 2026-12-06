/**
 * Low-level WebGL2 helpers: getting a context, checking support (engine rule 13), compiling shaders with
 * readable errors, setting uniforms by name, and drawing targets.
 */
import type { DataTexture, UniformValue, Uniforms } from './types.ts';

export const CONTEXT_OPTIONS: WebGLContextAttributes = {
  alpha: true,
  premultipliedAlpha: true,
  antialias: false,
  depth: false,
  stencil: false,
  preserveDrawingBuffer: false,
  powerPreference: 'high-performance',
};

export type WebGL2Support = { readonly ok: true } | { readonly ok: false; readonly message: string };

export const WEBGL2_MISSING_MESSAGE =
  'This tool needs WebGL2, which this browser or device does not offer right now. ' +
  'Try an up-to-date Chrome, Edge, Firefox or Safari, and check that hardware acceleration is switched on in the browser settings.';

/** Checks once whether this browser can give a WebGL2 context. */
export function checkWebGL2(createCanvas: () => HTMLCanvasElement | OffscreenCanvas = () => document.createElement('canvas')): WebGL2Support {
  try {
    const canvas = createCanvas();
    const gl = canvas.getContext('webgl2') as WebGL2RenderingContext | null;
    if (!gl) return { ok: false, message: WEBGL2_MISSING_MESSAGE };
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return { ok: true };
  } catch {
    return { ok: false, message: WEBGL2_MISSING_MESSAGE };
  }
}

export class ShaderError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ShaderError';
  }
}

function numbered(source: string): string {
  return source
    .split('\n')
    .map((line, i) => `${String(i + 1).padStart(4)}  ${line}`)
    .join('\n');
}

function compile(gl: WebGL2RenderingContext, type: number, source: string): WebGLShader {
  const shader = gl.createShader(type);
  if (!shader) throw new ShaderError('Could not create a shader (graphics context lost?)');
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS) && !gl.isContextLost()) {
    const log = gl.getShaderInfoLog(shader) ?? '';
    gl.deleteShader(shader);
    throw new ShaderError(`Shader did not compile:\n${log}\n${numbered(source)}`);
  }
  return shader;
}

interface UniformInfo {
  readonly location: WebGLUniformLocation;
  readonly type: number;
}

export interface Program {
  readonly program: WebGLProgram;
  /** Sets uniforms by name; names the shader does not use are ignored. */
  set(uniforms: Uniforms): void;
  has(name: string): boolean;
}

export function createProgram(gl: WebGL2RenderingContext, vertex: string, fragment: string): Program {
  const vs = compile(gl, gl.VERTEX_SHADER, vertex);
  const fs = compile(gl, gl.FRAGMENT_SHADER, fragment);
  const program = gl.createProgram();
  if (!program) throw new ShaderError('Could not create a shader program (graphics context lost?)');
  gl.attachShader(program, vs);
  gl.attachShader(program, fs);
  gl.linkProgram(program);
  gl.deleteShader(vs);
  gl.deleteShader(fs);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS) && !gl.isContextLost()) {
    throw new ShaderError(`Shader program did not link:\n${gl.getProgramInfoLog(program) ?? ''}`);
  }

  const uniforms = new Map<string, UniformInfo>();
  const count = (gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS) as number | null) ?? 0;
  for (let i = 0; i < count; i++) {
    const info = gl.getActiveUniform(program, i);
    if (!info) continue;
    const location = gl.getUniformLocation(program, info.name);
    if (location) uniforms.set(info.name.replace(/\[0\]$/, ''), { location, type: info.type });
  }

  return {
    program,
    has: (name) => uniforms.has(name),
    set(values) {
      for (const [name, value] of Object.entries(values)) {
        const info = uniforms.get(name);
        if (info) setUniform(gl, info, value);
      }
    },
  };
}

function setUniform(gl: WebGL2RenderingContext, { location, type }: UniformInfo, value: UniformValue): void {
  const list: ArrayLike<number> =
    typeof value === 'number' ? [value] : typeof value === 'boolean' ? [value ? 1 : 0] : (value as ArrayLike<number>);
  const floats = () => (list instanceof Float32Array ? list : new Float32Array(Array.from(list)));
  const ints = () => (list instanceof Int32Array ? list : new Int32Array(Array.from(list)));
  const uints = () => (list instanceof Uint32Array ? list : new Uint32Array(Array.from(list, (v) => v >>> 0)));
  switch (type) {
    case gl.FLOAT: return gl.uniform1fv(location, floats());
    case gl.FLOAT_VEC2: return gl.uniform2fv(location, floats());
    case gl.FLOAT_VEC3: return gl.uniform3fv(location, floats());
    case gl.FLOAT_VEC4: return gl.uniform4fv(location, floats());
    case gl.FLOAT_MAT2: return gl.uniformMatrix2fv(location, false, floats());
    case gl.FLOAT_MAT3: return gl.uniformMatrix3fv(location, false, floats());
    case gl.FLOAT_MAT4: return gl.uniformMatrix4fv(location, false, floats());
    case gl.INT:
    case gl.BOOL:
    case gl.SAMPLER_2D:
    case gl.UNSIGNED_INT_SAMPLER_2D:
    case gl.INT_SAMPLER_2D:
      return gl.uniform1iv(location, ints());
    case gl.INT_VEC2: case gl.BOOL_VEC2: return gl.uniform2iv(location, ints());
    case gl.INT_VEC3: case gl.BOOL_VEC3: return gl.uniform3iv(location, ints());
    case gl.INT_VEC4: case gl.BOOL_VEC4: return gl.uniform4iv(location, ints());
    case gl.UNSIGNED_INT: return gl.uniform1uiv(location, uints());
    case gl.UNSIGNED_INT_VEC2: return gl.uniform2uiv(location, uints());
    case gl.UNSIGNED_INT_VEC3: return gl.uniform3uiv(location, uints());
    case gl.UNSIGNED_INT_VEC4: return gl.uniform4uiv(location, uints());
    default:
      throw new ShaderError(`Uniform type 0x${type.toString(16)} is not supported`);
  }
}

/** How in-between results are stored: half floats (best) or 8-bit on GPUs that cannot draw into floats. */
export interface StorageFormat {
  readonly linear: boolean;
  readonly internalFormat: number;
  readonly type: number;
}

export function pickStorageFormat(gl: WebGL2RenderingContext): StorageFormat {
  if (gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float')) {
    return { linear: true, internalFormat: gl.RGBA16F, type: gl.HALF_FLOAT };
  }
  return { linear: false, internalFormat: gl.RGBA8, type: gl.UNSIGNED_BYTE };
}

/** A texture you can draw into. */
export interface Target {
  readonly texture: WebGLTexture;
  readonly framebuffer: WebGLFramebuffer;
  readonly width: number;
  readonly height: number;
}

export function createTarget(gl: WebGL2RenderingContext, width: number, height: number, internalFormat: number): Target {
  const texture = gl.createTexture();
  const framebuffer = gl.createFramebuffer();
  if (!texture || !framebuffer) throw new Error('Could not create a drawing target (graphics context lost?)');
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texStorage2D(gl.TEXTURE_2D, 1, internalFormat, width, height);
  setNearest(gl);
  gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
  const status = gl.checkFramebufferStatus(gl.FRAMEBUFFER);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  if (status !== gl.FRAMEBUFFER_COMPLETE && !gl.isContextLost()) {
    throw new Error(`Drawing target is not usable (status 0x${status.toString(16)})`);
  }
  return { texture, framebuffer, width, height };
}

export function deleteTarget(gl: WebGL2RenderingContext, target: Target | undefined): void {
  if (!target) return;
  gl.deleteTexture(target.texture);
  gl.deleteFramebuffer(target.framebuffer);
}

function setNearest(gl: WebGL2RenderingContext): void {
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
}

/** Uploads RGBA float data into a texture (read in GLSL with texelFetch). */
export function uploadDataTexture(gl: WebGL2RenderingContext, texture: WebGLTexture, data: DataTexture): void {
  if (data.data.length !== data.width * data.height * 4) throw new Error('Data texture has the wrong length');
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, data.width, data.height, 0, gl.RGBA, gl.FLOAT, data.data);
  setNearest(gl);
}
