import { code128Widths, CODE128_QUIET as QUIET } from './barcode.js';

export { code128Widths };

// SVG bars for the receipt number; nothing for text Code 128 B cannot hold.
export function Barcode({ value, className = '' }) {
  const widths = code128Widths(value);
  if (!widths) return null;
  const total = widths.reduce((a, b) => a + b, 0) + QUIET * 2;
  const starts = widths.reduce((list, w, i) => [...list, (list[i] ?? QUIET) + w], [QUIET]);
  const bars = widths.map((w, i) => i % 2 === 0 ? <rect key={i} x={starts[i]} y="0" width={w} height="1" /> : null);
  return <svg className={className} viewBox={`0 0 ${total} 1`} preserveAspectRatio="none" shapeRendering="crispEdges" role="img" aria-label={`Barcode ${value}`} fill="currentColor">{bars}</svg>;
}
