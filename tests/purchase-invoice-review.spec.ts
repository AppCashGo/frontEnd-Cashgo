import { expect, test } from '@playwright/test';
import { getReviewedPurchase, type InvoiceRow } from '../src/modules/inventory/utils/purchase-invoice-review';

test('includes fixed ICO and VAT without rounding the purchase subtotal to unit prices', () => {
  const line = { description: '', candidateIds: [] };
  const rows: InvoiceRow[] = [
    { ...line, id: 1, productId: 'poker', quantity: '3', baseCost: '46114,29', taxRate: '19', icoAmount: '41472', unitsPerPackage: '30' },
    { ...line, id: 2, productId: 'aguila', quantity: '5', baseCost: '46235,28', taxRate: '19', icoAmount: '68400', unitsPerPackage: '30' },
    { ...line, id: 3, productId: 'savilo', quantity: '1', baseCost: '0', taxRate: '0', icoAmount: '0', unitsPerPackage: '6' },
  ];
  const reviewed = getReviewedPurchase(rows);
  expect(reviewed).toMatchObject({
    valid: true,
    quantity: 246,
    total: 549599.94,
    icoTotal: 109872,
    vatTotal: 70208.67,
    items: [
      { productId: 'poker', quantity: 90, unitCost: 2290, lineTotal: 206100.02 },
      { productId: 'aguila', quantity: 150, unitCost: 2290, lineTotal: 343499.92 },
      { productId: 'savilo', quantity: 6, unitCost: 0, lineTotal: 0 },
    ],
  });
  const grouped = getReviewedPurchase(rows.map((row, index) => index === 1 ? { ...row, productId: 'poker' } : row));
  expect(grouped.items[0]).toEqual({ productId: 'poker', quantity: 240, unitCost: 2290, lineTotal: 549599.94 });
  expect(grouped.total).toBe(reviewed.total);
});

test('still accepts purchases without ICO', () => {
  expect(getReviewedPurchase([
    { id: 1, description: 'Producto', candidateIds: [], productId: '1', quantity: '2', baseCost: '1000', taxRate: '19' },
  ])).toMatchObject({ valid: true, icoTotal: 0, total: 2380, items: [{ unitCost: 1190, lineTotal: 2380 }] });
});
