// Code 128 (set B) barcode of the receipt number, drawn as SVG so it prints
// sharply on thermal and office printers without an extra library.
const PATTERNS = [
  '212222', '222122', '222221', '121223', '121322', '131222', '122213', '122312', '132212', '221213',
  '221312', '231212', '112232', '122132', '122231', '113222', '123122', '123221', '223211', '221132',
  '221231', '213212', '223112', '312131', '311222', '321122', '321221', '312212', '322112', '322211',
  '212123', '212321', '232121', '111323', '131123', '131321', '112313', '132113', '132311', '211313',
  '231113', '231311', '112133', '112331', '132131', '113123', '113321', '133121', '313121', '211331',
  '231131', '213113', '213311', '213131', '311123', '311321', '331121', '312113', '312311', '332111',
  '314111', '221411', '431111', '111224', '111422', '121124', '121421', '141122', '141221', '112214',
  '112412', '122114', '122411', '142112', '142211', '241211', '221114', '413111', '241112', '134111',
  '111242', '121142', '121241', '114212', '124112', '124211', '411212', '421112', '421211', '212141',
  '214121', '412121', '111143', '111341', '131141', '114113', '114311', '411113', '411311', '113141',
  '114131', '311141', '411131', '211412', '211214', '211232', '2331112',
];
const START_B = 104;
const STOP = 106;
const QUIET = 10;

// Bar/space widths (in modules) for `text`, or null if it has characters
// Code 128 set B cannot encode (outside printable ASCII).
export function code128B(text) {
  const value = String(text ?? '');
  if (!value || [...value].some(ch => ch.charCodeAt(0) < 32 || ch.charCodeAt(0) > 126)) return null;
  const codes = [START_B, ...[...value].map(ch => ch.charCodeAt(0) - 32)];
  const checksum = codes.reduce((sum, code, i) => sum + code * (i || 1), 0) % 103;
  return [...codes, checksum, STOP].map(code => PATTERNS[code]).join('');
}

export function ReceiptBarcode({ value }) {
  const widths = code128B(value);
  if (!widths) return null;
  const bars = [];
  let x = QUIET;
  [...widths].forEach((w, i) => {
    const width = Number(w);
    if (i % 2 === 0) bars.push(<rect key={i} x={x} y="0" width={width} height="40" />);
    x += width;
  });
  return <div className="receipt-barcode">
    <svg viewBox={`0 0 ${x + QUIET} 40`} preserveAspectRatio="none" shapeRendering="crispEdges" role="img" aria-label={`Barcode ${value}`}>{bars}</svg>
    <span>{value}</span>
  </div>;
}
