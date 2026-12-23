// Mirrors server/sale-inputs.js normalizePhone: keep a leading + and the
// digits only ("024 123 4567" -> "0241234567"). '' for blank input, null for
// anything that is not 9-15 digits. The server checks again.
export function normalizePhone(value) {
  const text = String(value ?? '').trim();
  if (!text) return '';
  if (!/^\+?[\d\s().-]+$/.test(text)) return null;
  const digits = text.replace(/\D/g, '');
  if (digits.length < 9 || digits.length > 15) return null;
  return `${text.startsWith('+') ? '+' : ''}${digits}`;
}

export const phoneHint = 'Enter 9 to 15 digits, for example 024 123 4567, or leave it blank.';

// Display only: group a stored Ghana number for reading ("0241234567" ->
// "024 123 4567", "+233241234567" -> "+233 24 123 4567"); others unchanged.
export function formatPhone(value) {
  const text = String(value || '');
  let m = text.match(/^(0\d{2})(\d{3})(\d{4})$/);
  if (m) return `${m[1]} ${m[2]} ${m[3]}`;
  m = text.match(/^\+233(\d{2})(\d{3})(\d{4})$/);
  if (m) return `+233 ${m[1]} ${m[2]} ${m[3]}`;
  return text;
}
