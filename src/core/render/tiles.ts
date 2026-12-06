/**
 * Splits a large export into pieces the GPU can draw quickly (engine rule 8). Windows resets the graphics
 * driver when one piece of GPU work takes more than about 2 seconds, so big exports are drawn in horizontal
 * strips (or a grid, when the picture is wider than the GPU allows) with a pause between pieces.
 *
 * Effects such as blur read neighbouring pixels, so each piece is drawn with an extra margin and only its
 * inner part is kept. That makes the joins invisible.
 */

export interface Rect {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export interface Tile extends Rect {
  /** The area actually drawn: the tile plus the margin, kept inside the picture. */
  readonly padded: Rect;
}

export interface TilePlanOptions {
  readonly width: number;
  readonly height: number;
  /** Pixels each tile must be drawn beyond its edges. */
  readonly margin: number;
  /** Largest texture side the GPU accepts. */
  readonly maxSide: number;
  /** Most pixels to draw in one piece (padded area). */
  readonly maxPixels: number;
}

const MIN_TILE = 32;

/** Tiles in reading order (top-down coordinates). They cover the picture exactly, with no overlap. */
export function planTiles({ width, height, margin, maxSide, maxPixels }: TilePlanOptions): Tile[] {
  if (!(width > 0 && height > 0)) throw new Error('planTiles needs a positive size');
  const m = Math.max(0, Math.ceil(margin));

  let tileW: number;
  let tileH: number;
  const stripRows = Math.min(maxSide - 2 * m, Math.floor(maxPixels / width) - 2 * m);
  if (width <= maxSide && stripRows >= Math.max(MIN_TILE, Math.min(m, 256))) {
    // Full-width strips: no sideways margin needed.
    tileW = width;
    tileH = stripRows;
  } else {
    // A grid of squares.
    const side = Math.min(maxSide, Math.floor(Math.sqrt(maxPixels))) - 2 * m;
    tileW = tileH = Math.max(MIN_TILE, side);
  }
  tileW = Math.min(tileW, width);
  tileH = Math.min(tileH, height);

  // Spread the picture evenly over the tiles instead of leaving a thin last one.
  const cols = Math.ceil(width / tileW);
  const rows = Math.ceil(height / tileH);
  const colW = Math.ceil(width / cols);
  const rowH = Math.ceil(height / rows);

  const tiles: Tile[] = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const x = c * colW;
      const y = r * rowH;
      const w = Math.min(colW, width - x);
      const h = Math.min(rowH, height - y);
      if (w <= 0 || h <= 0) continue;
      const px = Math.max(0, x - m);
      const py = Math.max(0, y - m);
      tiles.push({
        x,
        y,
        width: w,
        height: h,
        padded: { x: px, y: py, width: Math.min(width, x + w + m) - px, height: Math.min(height, y + h + m) - py },
      });
    }
  }
  return tiles;
}

/** Pixel size for a ratio and a longest side, for example 4:5 at 1080 → 864 × 1080. */
export function sizeForRatio(ratio: { readonly w: number; readonly h: number }, longestSide: number): { width: number; height: number } {
  const side = Math.max(1, Math.round(longestSide));
  if (ratio.w >= ratio.h) return { width: side, height: Math.max(1, Math.round((side * ratio.h) / ratio.w)) };
  return { width: Math.max(1, Math.round((side * ratio.w) / ratio.h)), height: side };
}
