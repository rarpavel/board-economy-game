/**
 * The pawn-set figures of the board (`board/pawnShapes.ts`, drawn with PixiJS `Graphics`) as SVG paths, for the
 * «Скіни → Фішки» previews in the DOM without a WebGL canvas per tile. It records the subset of the `Graphics` path API
 * the figures use, with PixiJS v8 semantics: shapes add to the current path; `fill` or `stroke` paints it and starts
 * a new one; a `stroke` straight after a `fill` (or the other way round) paints the same path again.
 */

export interface FillStyle {
  readonly color: number;
  readonly alpha?: number;
}

export interface StrokeStyle {
  readonly width: number;
  readonly color: number;
}

export interface SvgShape {
  readonly d: string;
  readonly fill?: string;
  readonly fillOpacity?: number;
  readonly stroke?: string;
  readonly strokeWidth?: number;
}

const r2 = (n: number): string => String(Math.round(n * 100) / 100);
const pt = (x: number, y: number): string => `${r2(x)} ${r2(y)}`;

/** A 24-bit colour number (as PixiJS takes it) → `#rrggbb`. */
export function hexColor(n: number): string {
  return `#${n.toString(16).padStart(6, '0')}`;
}

/** Records PixiJS-style path calls as SVG shapes (see the file comment). */
export class SvgPen {
  readonly shapes: SvgShape[] = [];
  private d: string[] = [];
  private last: { readonly kind: 'fill' | 'stroke'; readonly d: string } | null = null;
  private x: number | null = null;
  private y: number | null = null;

  /** A path start with nothing drawn from it yet; a closed shape or a new `moveTo` replaces it (as in PixiJS). */
  private dropLoneMove(): void {
    const tail = this.d[this.d.length - 1];
    if (tail !== undefined && /^M[^A-Za-z]*$/.test(tail)) this.d.pop();
  }

  private add(segment: string, x: number, y: number): this {
    this.d.push(segment);
    this.x = x;
    this.y = y;
    this.last = null;
    return this;
  }

  moveTo(x: number, y: number): this {
    this.dropLoneMove();
    return this.add(`M${pt(x, y)}`, x, y);
  }

  lineTo(x: number, y: number): this {
    return this.add(this.x === null ? `M${pt(x, y)}` : `L${pt(x, y)}`, x, y);
  }

  quadraticCurveTo(cpx: number, cpy: number, x: number, y: number): this {
    if (this.x === null || this.y === null) this.d.push(`M${pt(cpx, cpy)}`);
    return this.add(`Q${pt(cpx, cpy)} ${pt(x, y)}`, x, y);
  }

  closePath(): this {
    this.d.push('Z');
    this.last = null;
    return this;
  }

  /** Clockwise on screen from `start` to `end` (radians), joined to the current point by a line, as in PixiJS. */
  arc(cx: number, cy: number, radius: number, start: number, end: number): this {
    const sx = cx + radius * Math.cos(start);
    const sy = cy + radius * Math.sin(start);
    const ex = cx + radius * Math.cos(end);
    const ey = cy + radius * Math.sin(end);
    let span = end - start;
    while (span <= 0) span += 2 * Math.PI;
    const large = span > Math.PI ? 1 : 0;
    this.d.push(this.x === null ? `M${pt(sx, sy)}` : `L${pt(sx, sy)}`);
    return this.add(`A${r2(radius)} ${r2(radius)} 0 ${large} 1 ${pt(ex, ey)}`, ex, ey);
  }

  ellipse(cx: number, cy: number, rx: number, ry: number): this {
    this.dropLoneMove();
    this.d.push(
      `M${pt(cx - rx, cy)}A${r2(rx)} ${r2(ry)} 0 1 0 ${pt(cx + rx, cy)}A${r2(rx)} ${r2(ry)} 0 1 0 ${pt(cx - rx, cy)}Z`,
    );
    this.x = null;
    this.y = null;
    this.last = null;
    return this;
  }

  circle(cx: number, cy: number, radius: number): this {
    return this.ellipse(cx, cy, radius, radius);
  }

  rect(x: number, y: number, w: number, h: number): this {
    this.dropLoneMove();
    this.d.push(`M${pt(x, y)}h${r2(w)}v${r2(h)}h${r2(-w)}Z`);
    this.x = null;
    this.y = null;
    this.last = null;
    return this;
  }

  roundRect(x: number, y: number, w: number, h: number, radius: number): this {
    this.dropLoneMove();
    const r = Math.min(radius, w / 2, h / 2);
    const a = `A${r2(r)} ${r2(r)} 0 0 1`;
    this.d.push(
      `M${pt(x + r, y)}H${r2(x + w - r)}${a} ${pt(x + w, y + r)}V${r2(y + h - r)}${a} ${pt(x + w - r, y + h)}` +
        `H${r2(x + r)}${a} ${pt(x, y + h - r)}V${r2(y + r)}${a} ${pt(x + r, y)}Z`,
    );
    this.x = null;
    this.y = null;
    this.last = null;
    return this;
  }

  poly(points: readonly number[], close = true): this {
    const pairs: string[] = [];
    for (let i = 0; i + 1 < points.length; i += 2)
      pairs.push(pt(points[i] ?? 0, points[i + 1] ?? 0));
    if (pairs.length === 0) return this;
    this.dropLoneMove();
    this.d.push(`M${pairs.join('L')}${close ? 'Z' : ''}`);
    this.x = null;
    this.y = null;
    this.last = null;
    return this;
  }

  /** The current path, or the one just painted when nothing was added since (PixiJS `_tick === 0`). */
  private take(kind: 'fill' | 'stroke'): string {
    const empty = this.d.every((seg) => /^M[^A-Za-z]*$/.test(seg));
    if (empty && this.last !== null && this.last.kind !== kind) return this.last.d;
    return empty ? '' : this.d.join('');
  }

  /** A new path starts at the last point, as PixiJS `_initNextPathLocation` does. */
  private done(kind: 'fill' | 'stroke', d: string): this {
    this.d = this.x === null || this.y === null ? [] : [`M${pt(this.x, this.y)}`];
    this.last = { kind, d };
    return this;
  }

  fill(style: FillStyle): this {
    const d = this.take('fill');
    if (d !== '')
      this.shapes.push({
        d,
        fill: hexColor(style.color),
        ...(style.alpha === undefined ? {} : { fillOpacity: style.alpha }),
      });
    return this.done('fill', d);
  }

  stroke(style: StrokeStyle): this {
    const d = this.take('stroke');
    if (d !== '')
      this.shapes.push({
        d,
        fill: 'none',
        stroke: hexColor(style.color),
        strokeWidth: style.width,
      });
    return this.done('stroke', d);
  }
}
