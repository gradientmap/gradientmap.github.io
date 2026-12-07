import { describe, expect, it } from 'vitest';
import { DesignFormatError, type Design } from './design.ts';
import { designToHash, hashToDesign, isDesignHash, LINK_VERSION, LinkError } from './link.ts';
import { DEMO_V1_JSON, demoFormat } from './testing/demo-format.ts';

/** Unpacks a link's data by hand, to see exactly what it holds. */
async function unpack(hash: string): Promise<Record<string, unknown>> {
  const text = hash.slice(hash.indexOf('.') + 1).replace(/-/g, '+').replace(/_/g, '/');
  const bytes = Uint8Array.from(atob(text + '='.repeat((4 - (text.length % 4)) % 4)), (c) => c.charCodeAt(0));
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  return JSON.parse(new TextDecoder().decode(await new Response(stream).arrayBuffer()));
}

describe('shareable links', () => {
  it('round-trips a design exactly, after the # with a link version', async () => {
    const design = demoFormat.create({ seed: 4242, ratio: { w: 9, h: 16 } });
    const edited = { ...design, settings: { ...design.settings, angle: 33, grainAmount: 0.47 } };
    const hash = await designToHash(edited);
    expect(hash.startsWith(`design=${LINK_VERSION}.`)).toBe(true);
    expect(hash).toMatch(/^design=\d+\.[A-Za-z0-9_-]+$/);
    expect(isDesignHash(`#${hash}`)).toBe(true);
    expect(await hashToDesign(`#${hash}`, demoFormat)).toEqual(edited);
  });

  it('is compressed', async () => {
    const hash = await designToHash(demoFormat.create({ seed: 1 }));
    expect(hash.length).toBeLessThan(JSON.stringify(demoFormat.create({ seed: 1 })).length);
  });

  it('holds the design document only, never anything else', async () => {
    const design = { ...demoFormat.create({ seed: 1 }), locks: ['setting:angle'], name: 'Secret name', thumbnail: 'data:image/png;base64,AAAA' };
    const raw = await unpack(await designToHash(design as Design));
    expect(Object.keys(raw).sort()).toEqual(['data', 'ratio', 'seed', 'settings', 'tool', 'version']);
  });

  it('keeps opening links made with an older design version (upgrade test)', async () => {
    const old = JSON.parse(DEMO_V1_JSON) as Design;
    const opened = await hashToDesign(await designToHash(old), demoFormat);
    expect(opened.version).toBe(demoFormat.version);
    expect(opened.seed).toBe(1234);
    expect(opened.settings.grainAmount).toBe(0.35);
    expect(opened.data).toEqual(demoFormat.parse(old).data);
  });

  it('explains damaged links, links from a newer version, and links for another tool', async () => {
    await expect(hashToDesign('#design=1.!!!', demoFormat)).rejects.toBeInstanceOf(LinkError);
    await expect(hashToDesign('#design=1.AAAA', demoFormat)).rejects.toBeInstanceOf(LinkError);
    await expect(hashToDesign('#something-else', demoFormat)).rejects.toBeInstanceOf(LinkError);
    const newer = (await designToHash(demoFormat.create({ seed: 1 }))).replace(`design=${LINK_VERSION}.`, `design=${LINK_VERSION + 1}.`);
    await expect(hashToDesign(newer, demoFormat)).rejects.toMatchObject({ reason: 'newer-version' });
    const other = await designToHash({ ...demoFormat.create({ seed: 1 }), tool: 'sunset' });
    await expect(hashToDesign(other, demoFormat)).rejects.toBeInstanceOf(DesignFormatError);
  });
});
