/**
 * Shareable links (privacy rule 4): the whole design, settings only, after the `#` of the address. The part
 * after `#` never reaches a server. It is compressed with the browser's own CompressionStream (deflate),
 * written in URL-safe base64, and carries a link version, so links made today keep opening after the
 * design format changes: the design inside still has its own `version` and is upgraded when opened.
 *
 * A link holds exactly the design document (tool, version, seed, ratio, settings, data): no locks, names,
 * dates, pictures or anything about the person or device.
 *
 * Address shape: `https://…/sunset/#design=1.<data>`.
 */
import { DesignFormatError, type Design, type DesignFormat } from './design.ts';
import type { SettingValues } from './settings.ts';

export const LINK_VERSION = 1;
const KEY = 'design=';
/** Largest design a link may unpack to, so a broken or hostile link cannot fill the memory. */
const MAX_UNPACKED_BYTES = 512 * 1024;

export class LinkError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'LinkError';
  }
}

function toBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(text: string): Uint8Array {
  if (!/^[A-Za-z0-9_-]*$/.test(text)) throw new LinkError('This link is damaged.');
  const padded = text.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (text.length % 4)) % 4);
  let binary: string;
  try {
    binary = atob(padded);
  } catch {
    throw new LinkError('This link is damaged.');
  }
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) out[i] = binary.charCodeAt(i);
  return out;
}

async function pipe(bytes: Uint8Array, stream: CompressionStream | DecompressionStream, limit = Infinity): Promise<Uint8Array> {
  const reader = new Blob([bytes as BlobPart]).stream().pipeThrough(stream).getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > limit) {
      await reader.cancel();
      throw new LinkError('This link is too large to open.');
    }
    chunks.push(value);
  }
  const out = new Uint8Array(size);
  let at = 0;
  for (const c of chunks) {
    out.set(c, at);
    at += c.length;
  }
  return out;
}

/** The design document a link holds: only the fields of the design format, nothing else. */
function linkDocument(design: Design): Record<string, unknown> {
  const { tool, version, seed, ratio, settings, data } = design;
  return { tool, version, seed, ratio, settings, data };
}

/** The part after `#` for a design, for example `design=1.q1ZK…`. */
export async function designToHash(design: Design): Promise<string> {
  const json = new TextEncoder().encode(JSON.stringify(linkDocument(design)));
  const packed = await pipe(json, new CompressionStream('deflate-raw'));
  return `${KEY}${LINK_VERSION}.${toBase64Url(packed)}`;
}

/** True when the address's `#` part holds a design (with or without the `#`). */
export function isDesignHash(hash: string): boolean {
  return hash.replace(/^#/, '').startsWith(KEY);
}

/**
 * Opens the design in a link's `#` part, upgraded to the current format. Throws LinkError for a damaged
 * link and DesignFormatError for a design of another tool or a newer version.
 */
export async function hashToDesign<V extends SettingValues, Data>(hash: string, format: DesignFormat<V, Data>): Promise<Design<V, Data>> {
  const body = hash.replace(/^#/, '');
  if (!body.startsWith(KEY)) throw new LinkError('This link does not hold a design.');
  const rest = body.slice(KEY.length);
  const dot = rest.indexOf('.');
  const version = Number(rest.slice(0, dot));
  if (dot < 1 || !Number.isInteger(version) || version < 1) throw new LinkError('This link is damaged.');
  if (version > LINK_VERSION) {
    throw new DesignFormatError('newer-version', `This link was made with a newer version of ${format.name}. Reload the page to update, then open the link again.`);
  }
  let json: unknown;
  try {
    const unpacked = await pipe(fromBase64Url(rest.slice(dot + 1)), new DecompressionStream('deflate-raw'), MAX_UNPACKED_BYTES);
    json = JSON.parse(new TextDecoder().decode(unpacked));
  } catch (error) {
    if (error instanceof LinkError) throw error;
    throw new LinkError('This link is damaged.');
  }
  return format.parse(json);
}
