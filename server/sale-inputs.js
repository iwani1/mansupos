import { z } from 'zod';
import { AppError } from './errors.js';

// Shared schema for both the web checkout and the protected desktop ledger.
// The practice-only Windows build imports this file without importing Woo,
// server routes, catalogue IO or production payment adapters.
export const prepareSchema = z.object({
  idempotencyKey: z.string().uuid(),
  saleType: z.enum(['retail', 'wholesale']).optional().default('retail'),
  // A buyer name is optional on new wholesale orders. buyerId remains accepted
  // for outstanding orders made by the previous named-buyer checkout.
  buyerId: z.string().uuid().optional(),
  buyerName: z.string().trim().max(120).optional(),
  // Optional buyer phone (owner decision, 5 Dec 2026) for retail and wholesale.
  buyerPhone: z.string().trim().max(40).optional(),
  // Optional customer location or delivery address, printed on the receipt.
  buyerLocation: z.string().trim().max(200).optional(),
  wholesaleApproved: z.boolean().optional().default(false),
  items: z.array(z.object({
    productId: z.number().int().positive(), variationId: z.number().int().min(0).optional().default(0),
    quantity: z.number().int().min(1).max(999), agreedUnitPrice: z.number().int().min(1).max(100000000).optional(),
  }).strict()).min(1).max(100),
  note: z.string().trim().max(250).optional().default(''),
}).strict().superRefine((value, ctx) => {
  // eslint-disable-next-line no-control-regex -- Buyer names appear on orders, receipts and exports.
  if (value.buyerName && (value.buyerName.length < 2 || /[\u0000-\u001f\u007f]/.test(value.buyerName))) ctx.addIssue({ code: 'custom', path: ['buyerName'], message: 'Use a single-line buyer name of at least two characters, or leave it blank.' });
  if (value.buyerPhone && !normalizePhone(value.buyerPhone)) ctx.addIssue({ code: 'custom', path: ['buyerPhone'], message: 'Enter a phone number of 9 to 15 digits (for example 024 123 4567 or +233 24 123 4567), or leave it blank.' });
  // eslint-disable-next-line no-control-regex -- Printed on one receipt line.
  if (value.buyerLocation && /[\u0000-\u001f\u007f]/.test(value.buyerLocation)) ctx.addIssue({ code: 'custom', path: ['buyerLocation'], message: 'Write the customer location on one line.' });
  if (value.saleType === 'wholesale') {
    if (value.buyerId && value.buyerName) ctx.addIssue({ code: 'custom', path: ['buyerName'], message: 'Provide either a buyer name or an existing buyer ID, not both.' });
    value.items.forEach((item, i) => { if (item.agreedUnitPrice === undefined) ctx.addIssue({ code: 'custom', path: ['items', i, 'agreedUnitPrice'], message: 'Enter an agreed tax-inclusive unit price for every wholesale line.' }); });
    if (!value.wholesaleApproved) ctx.addIssue({ code: 'custom', path: ['wholesaleApproved'], message: 'An owner or manager must approve the wholesale quote before preparing an order.' });
  } else {
    if (value.buyerId || value.wholesaleApproved) ctx.addIssue({ code: 'custom', path: ['buyerId'], message: 'A saved buyer and approval require a wholesale sale.' });
    value.items.forEach((item, i) => { if (item.agreedUnitPrice !== undefined) ctx.addIssue({ code: 'custom', path: ['items', i, 'agreedUnitPrice'], message: 'Retail prices come from WooCommerce; do not send prices from the browser.' }); });
  }
});
export const paymentSchema = z.object({
  method: z.enum(['cash', 'momo', 'bank', 'card']),
  reference: z.string().trim().max(80).optional().default(''),
  tendered: z.number().int().min(0).max(100000000).optional(),
  confirmed: z.literal(true),
}).strict().superRefine((value, ctx) => {
  // The reference is optional (owner decision). MoMo and bank references can
  // be long digit strings, so the card-number guard applies to card only.
  if (value.method === 'card' && /\d{13,19}/.test(value.reference.replace(/\D/g, ''))) ctx.addIssue({ code: 'custom', path: ['reference'], message: 'Never enter a full card number. Use the merchant or terminal reference.' });
});

// Goods leave now, the customer pays when they arrive. This is not a payment
// method: how the money was collected is recorded later with paymentSchema.
export const deliverySchema = z.object({
  buyerName: z.string().trim().max(120).optional().default(''),
  buyerPhone: z.string().trim().max(40),
  // Left out: keep the location already on the sale. Empty: remove it.
  address: z.string().trim().max(200).optional(),
  confirmed: z.literal(true),
}).strict().superRefine((value, ctx) => {
  // eslint-disable-next-line no-control-regex -- Names and addresses appear on orders and slips.
  const unsafe = /[\u0000-\u001f\u007f]/;
  if (value.buyerName && (value.buyerName.length < 2 || unsafe.test(value.buyerName))) ctx.addIssue({ code: 'custom', path: ['buyerName'], message: 'Use a single-line customer name of at least two characters, or leave it blank.' });
  if (!normalizePhone(value.buyerPhone)) ctx.addIssue({ code: 'custom', path: ['buyerPhone'], message: 'Enter the customer phone number (9 to 15 digits). It is needed to collect the money.' });
  if (value.address && unsafe.test(value.address)) ctx.addIssue({ code: 'custom', path: ['address'], message: 'Write the delivery address on one line.' });
});

// The location is kept at the end of the order note, so WooCommerce shows it
// too and the ledger needs no new column (older versions can still open it).
const LOCATION = /(?:^| · )Location: ([^\n]*)$/;
export const locationOf = note => String(note || '').match(LOCATION)?.[1].trim() || '';
export function withLocation(note, location) {
  if (location === undefined) return String(note || '');
  return [String(note || '').replace(LOCATION, ''), location && `Location: ${location}`].filter(Boolean).join(' · ');
}

// Keep a leading + and the digits only: "024 123 4567" -> "0241234567".
// Returns '' for blank input and null for anything that is not 9-15 digits.
export function normalizePhone(value) {
  const text = String(value ?? '').trim();
  if (!text) return '';
  if (!/^\+?[\d\s().-]+$/.test(text)) return null;
  const digits = text.replace(/\D/g, '');
  if (digits.length < 9 || digits.length > 15) return null;
  return `${text.startsWith('+') ? '+' : ''}${digits}`;
}

export function normalizeItems(items) {
  const merged = new Map();
  for (const item of items) {
    const key = `${item.productId}:${item.variationId || 0}`;
    const current = merged.get(key) || { productId: item.productId, variationId: item.variationId || 0, quantity: 0, ...(item.agreedUnitPrice !== undefined ? { agreedUnitPrice: item.agreedUnitPrice } : {}) };
    if (current.agreedUnitPrice !== item.agreedUnitPrice) throw new AppError('Use one agreed unit price for each product option in a wholesale order.', 400);
    current.quantity += item.quantity;
    if (current.quantity > 999) throw new AppError('A single cart line cannot exceed 999 units.', 400);
    merged.set(key, current);
  }
  return [...merged.values()].sort((a, b) => a.productId - b.productId || a.variationId - b.variationId);
}
