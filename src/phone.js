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
