import { describe, expect, it } from 'vitest';
import { TOOLS, cardDots } from './registry.ts';

const HEX = /^#[0-9a-f]{6}$/i;

describe('tool registry', () => {
  it('lists Sunset, Story maker and Patterns in that order', () => {
    expect(TOOLS.map((t) => t.name)).toEqual(['Sunset', 'Story maker', 'Patterns']);
  });

  it('has unique ids', () => {
    expect(new Set(TOOLS.map((t) => t.id)).size).toBe(TOOLS.length);
  });

  it('gives every live tool a site path and a five-colour spectrum', () => {
    for (const tool of TOOLS.filter((t) => t.status === 'live')) {
      expect(tool.path).toMatch(/^\/[a-z0-9-]+\/$/);
      expect(tool.spectrum).toHaveLength(5);
      for (const colour of tool.spectrum) expect(colour).toMatch(HEX);
      expect(cardDots(tool)).toHaveLength(3);
    }
  });

  it('gives tools that are coming later no path', () => {
    for (const tool of TOOLS.filter((t) => t.status === 'coming-later')) expect(tool.path).toBeNull();
  });

  it('links Sunset and the story maker to their pages', () => {
    expect(TOOLS.find((t) => t.id === 'sunset')?.path).toBe('/sunset/');
    expect(TOOLS.find((t) => t.id === 'story-maker')?.path).toBe('/mymusicjourney/');
  });
});
