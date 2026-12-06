/**
 * The list of tools shown on the homepage (docs/ui-spec.md, "Homepage").
 * Add a tool here and its card appears. src/core and src/ui never read this file (engine rule 11).
 */

export type ToolStatus = 'live' | 'coming-later';

export interface ToolEntry {
  /** Short id, used for element ids and keys. */
  readonly id: string;
  readonly name: string;
  /** One line under the name. */
  readonly subtitle: string;
  /** The full description, shown on hover, focus and on touch screens. */
  readonly description: string;
  /** The tool's colours from dark to light, as #rrggbb. Empty until the tool has its own. */
  readonly spectrum: readonly string[];
  /** Address on this site, or null while the tool is not available yet. */
  readonly path: string | null;
  readonly status: ToolStatus;
}

export const TOOLS: readonly ToolEntry[] = [
  {
    id: 'sunset',
    name: 'Sunset',
    subtitle: 'Gradients and motion gradients',
    description: 'From soft glows to liquid swirls. Drag colour points, shuffle until it clicks, export up to 4K.',
    spectrum: ['#5B2A86', '#C2187A', '#F25C54', '#F7931E', '#FFC93C'],
    path: '/sunset/',
    status: 'live',
  },
  {
    // A separate repository (gradientmap/mymusicjourney), served on the same domain.
    id: 'story-maker',
    name: 'Story maker',
    subtitle: 'Album ratings for Instagram stories',
    description:
      'Search an album, set your score and favourite tracks, and get a story with a background drawn from the cover.',
    spectrum: ['#2B2A8C', '#5B4FD6', '#A86BDB', '#E79AC9', '#FFD3E2'],
    path: '/mymusicjourney/',
    status: 'live',
  },
  {
    id: 'patterns',
    name: 'Patterns',
    subtitle: 'Coming later',
    description: 'Seamless repeats, geometric tiles and organic textures, on the same engine as Sunset.',
    spectrum: [],
    path: null,
    status: 'coming-later',
  },
];

/** The three colours shown as dots on a card: the middle of the spectrum. */
export function cardDots(tool: ToolEntry): readonly string[] {
  return tool.spectrum.length >= 5 ? tool.spectrum.slice(1, 4) : tool.spectrum.slice(0, 3);
}
