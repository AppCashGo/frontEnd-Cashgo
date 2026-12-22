import { expect, test } from '@playwright/test';
import { configureInvoicePresentation, invoicePresentationUnits, parseInvoiceRow, presentationUnits, getReviewedPurchase, type InvoiceRow } from '../src/modules/inventory/utils/purchase-invoice-review';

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

test('reconciles Coca-Cola delivery support with discounts, IBUA and actual units', () => {
  const values = [
    ['brisa', '1', '12500', '3125', '0', '6'],
    ['atun', '4', '6300', '5040', '0', undefined],
    ['ginger', '1', '22880', '0', '1920', '12'],
    ['coca3', '3', '8383,333333', '0', '3600', undefined],
    ['coca15', '1', '57800', '0', '7200', '12'],
    ['trululu', '1', '43000', '0', '0', undefined],
    ['sprite', '1', '25100', '0', '0', '12'],
  ] as const;
  const rows: InvoiceRow[] = values.map(([productId, quantity, baseCost, discountAmount, ibuaAmount, unitsPerPackage], index) => ({
    id: index + 1, productId, description: productId, quantity, baseCost, discountAmount,
    ibuaAmount, unitsPerPackage, taxRate: '0', candidateIds: [],
  }));
  expect(getReviewedPurchase(rows)).toMatchObject({
    valid: true, quantity: 50, total: 216185, discountTotal: 8165, ibuaTotal: 12720, icoTotal: 0,
    items: [
      { productId: 'brisa', quantity: 6, unitCost: 1562.5, lineTotal: 9375 },
      { productId: 'atun', quantity: 4, unitCost: 5040, lineTotal: 20160 },
      { productId: 'ginger', quantity: 12, unitCost: 2066.67, lineTotal: 24800 },
      { productId: 'coca3', quantity: 3, unitCost: 9583.33, lineTotal: 28750 },
      { productId: 'coca15', quantity: 12, unitCost: 5416.67, lineTotal: 65000 },
      { productId: 'trululu', quantity: 1, unitCost: 43000, lineTotal: 43000 },
      { productId: 'sprite', quantity: 12, unitCost: 2091.67, lineTotal: 25100 },
    ],
  });
  expect(getReviewedPurchase([{ ...rows[0], discountAmount: '13000' }]).valid).toBe(false);
});

test('converts ARA egg trays according to the linked inventory presentation', () => {
  const source = {
    description: 'HUEVO AA X 30', catalogSearchName: 'Huevo AA',
    quantity: 10, unitCost: 14990, lineTotal: 149900, taxRate: 0,
    sku: null, barcode: '7709327384956', isPackage: false, unitsPerPackage: null,
  };
  const row: InvoiceRow = {
    id: 1, description: source.description, quantity: '10', baseCost: '14990',
    taxRate: '0', productId: 'egg', candidateIds: [],
    sourcePackSize: invoicePresentationUnits(source),
  };
  expect(row.sourcePackSize).toBe(30);
  const egg = configureInvoicePresentation(row, { name: 'Huevo AA', unit: 'UNIT', variantName: null });
  expect(parseInvoiceRow(egg)).toMatchObject({ valid: true, quantity: 300, unitCost: 499.67, lineTotal: 149900 });
  const tray = configureInvoicePresentation(row, { name: 'Huevo AA x 30', unit: 'UNIT', variantName: null });
  expect(parseInvoiceRow(tray)).toMatchObject({ valid: true, quantity: 10, unitCost: 14990, lineTotal: 149900 });
  const halfDozen = configureInvoicePresentation(row, { name: 'Huevo AA media docena', unit: 'PACK', variantName: null });
  expect(parseInvoiceRow(halfDozen)).toMatchObject({ valid: true, quantity: 50, unitCost: 2998, lineTotal: 149900 });
  const unknownTray = configureInvoicePresentation(row, { name: 'Cubeta de huevo AA', unit: 'PACK', variantName: null });
  expect(parseInvoiceRow(unknownTray).valid).toBe(false);
  const incompatible = configureInvoicePresentation({ ...row, quantity: '1' }, { name: 'Huevo AA docena', unit: 'PACK', variantName: null });
  expect(parseInvoiceRow(incompatible).valid).toBe(false);
  expect(presentationUnits('Coca Cola 600 ml')).toBeNull();
  expect(presentationUnits('Agua x 600 ml')).toBeNull();
  expect(invoicePresentationUnits({ ...source, description: 'COCA COLA PET(6)', quantity: 3, totalUnits: 3 })).toBe(1);
});
