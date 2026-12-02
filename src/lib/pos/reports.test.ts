import { describe, expect, it } from "vitest";
import { returnAmount, returnableQty, type Cart, type CartLine } from "./cart";
import type { Product, Supplier } from "./catalog";
import type { Sale } from "./db";
import { dayKey, daySummary, supplierReport } from "./reports";

const NOW = new Date(2026, 10, 10, 12, 0).getTime();
const DAY = dayKey(NOW);

const line = (over: Partial<CartLine> = {}): CartLine => ({
  key: "p1__o1__10",
  productId: "p1",
  optionId: "o1",
  name: "שוקולד",
  optionLabel: "100 גרם",
  supplierName: "ספק",
  unitPrice: 10,
  qty: 3,
  ...over,
});

const sale = (over: Partial<Sale> = {}): Sale => ({
  id: "s1",
  cartNumber: 1,
  at: NOW,
  seller: "רבקה",
  lines: [line()],
  payments: [{ id: "x", method: "cash", amount: 30, at: NOW }],
  customerName: "",
  customerPhone: "",
  returns: [],
  ...over,
});

const supplier = (over: Partial<Supplier> = {}): Supplier => ({
  id: "sup",
  name: "ספק",
  phone: "",
  model: "commission",
  commissionRate: 20,
  payouts: [],
  ...over,
});

const products: Product[] = [
  {
    id: "p1",
    name: "שוקולד",
    categoryId: "c",
    supplierId: "sup",
    icon: "chocolate",
    status: "active",
    options: [{ id: "o1", label: "100 גרם", price: 12, stock: 5, active: true }],
  },
];

describe("returns", () => {
  it("refund uses the price actually paid, not the current catalog price", () => {
    expect(returnAmount(line({ unitPrice: 10 }), 2)).toBe(20);
  });

  it("cannot return more than was sold", () => {
    expect(returnableQty(line({ qty: 3 }), 2)).toBe(1);
    expect(returnableQty(line({ qty: 3 }), 3)).toBe(0);
  });
});

describe("day summary", () => {
  it("separates goods delivered from money received and open debts", () => {
    const openCart: Cart = {
      id: "c2",
      number: 2,
      lines: [line({ qty: 5 })], // 50
      payments: [{ id: "y", method: "credit", amount: 20, at: NOW }],
      customerName: "דנה",
      customerPhone: "",
      categoryPath: [],
      view: "catalog",
    };
    const sum = daySummary(DAY, [sale()], [openCart], []);
    expect(sum.deliveredValue).toBe(30);
    expect(sum.receiptsTotal).toBe(50);
    expect(sum.expectedCash).toBe(30);
    expect(sum.openDebtTotal).toBe(30);
  });

  it("returns reduce today's receipts", () => {
    const s = sale({
      returns: [{ id: "r", at: NOW, by: "x", lineKey: "p1__o1__10", qty: 1, amount: 10, method: "cash", damaged: false }],
    });
    expect(daySummary(DAY, [s], [], []).expectedCash).toBe(20);
  });
});

describe("supplier settlement", () => {
  it("commission supplier is owed the received amount minus the shop's rate", () => {
    const r = supplierReport(supplier({ commissionRate: 20 }), [sale()], products);
    expect(r.salesValue).toBe(30);
    expect(r.owedFromSales).toBe(24);
  });

  it("wholesale supplier has no running debt from sales", () => {
    expect(supplierReport(supplier({ model: "wholesale" }), [sale()], products).owedFromSales).toBe(0);
  });

  it("payouts reduce the balance", () => {
    const r = supplierReport(
      supplier({ payouts: [{ id: "p", at: NOW, amount: 10, note: "" }] }),
      [sale()],
      products,
    );
    expect(r.balance).toBe(14);
  });

  it("a product sold at a hand-typed price (מחיר אחר) still counts for its supplier", () => {
    const custom = line({ key: "p1__p1__custom__7", unitPrice: 7, qty: 2 });
    const r = supplierReport(supplier({ commissionRate: 20 }), [sale({ lines: [custom] })], products);
    expect(r.salesValue).toBe(14);
    expect(r.owedFromSales).toBe(11.2);
  });
});

import { soldItems } from "./reports";
describe("sold items record", () => {
  it("marks a typed-price line as נמכר with its sub-category, size and typed price", () => {
    const l = line({ unitPrice: 17.5, qty: 1, manualPrice: true, optionLabel: "100 גרם · מחיר אחר" });
    const [row] = soldItems(DAY, [sale({ lines: [l] })], products, [{ id: "c", name: "שוקולד מריר" }]);
    expect(row).toMatchObject({ status: "נמכר", subcategory: "שוקולד מריר", size: "100 גרם", unitPrice: 17.5, typedPrice: true });
  });
});
