import { describe, expect, it } from "vitest";
import { addLine, balanceDue, changeDue, changeQty, customPriceItem, manualCategoryId, parseMoney, type CartLine } from "./cart";
import { availableStock, emptyCart, seedState } from "./db";

const choc = {
  productId: "p1",
  optionId: "o50",
  name: "שוקולד מריר",
  optionLabel: "50 גרם",
  supplierName: "ספק",
  unitPrice: 12,
};

describe("cart rules", () => {
  it("same product, same option and price increases qty on the existing line", () => {
    const first = addLine([], choc);
    const second = addLine(first.lines, choc);
    expect(second.merged).toBe(true);
    expect(second.lines).toHaveLength(1);
    expect(second.lines[0]!.qty).toBe(2);
  });

  it("a different sale option goes on a separate line", () => {
    const first = addLine([], choc);
    const second = addLine(first.lines, { ...choc, optionId: "o100", unitPrice: 22 });
    expect(second.lines).toHaveLength(2);
  });

  it("minus never drops quantity below 1", () => {
    const { lines } = addLine([], choc);
    const after = changeQty(lines as CartLine[], lines[0]!.key, -1);
    expect(after[0]!.qty).toBe(1);
  });

  it("partial payment leaves the remaining balance open", () => {
    const { lines } = addLine([], choc, 3); // 36
    expect(balanceDue({ lines, payments: [{ id: "a", method: "cash", amount: 20, at: 0 }] })).toBe(16);
  });

  it("change is never negative", () => {
    expect(changeDue(50, 36)).toBe(14);
    expect(changeDue(20, 36)).toBe(0);
  });

  it("money input accepts comma and rejects empty or negative values", () => {
    expect(parseMoney("12,5")).toBe(12.5);
    expect(parseMoney("")).toBeNull();
    expect(parseMoney("-3")).toBeNull();
    expect(parseMoney("abc")).toBeNull();
  });
});

describe("מחיר אחר (typed price)", () => {
  it("reserves stock from the sale option the seller chose", () => {
    const s = seedState();
    const product = s.products.find((p) => p.options.length > 1)!;
    const option = product.options[1]!;
    const before = availableStock(s, option.id);
    const item = customPriceItem({ productId: product.id, name: product.name, supplierName: "", option, price: 7 });
    const cart = { ...emptyCart(1), lines: addLine([], item, 2).lines };
    const after = availableStock({ ...s, pos: { ...s.pos, carts: [cart] } }, option.id);
    expect(item.optionId).toBe(option.id);
    expect(after).toBe(before - 2);
  });

  it("keeps the typed price and stays separate from the regular-price line", () => {
    const option = { id: "o50", label: "50 גרם" };
    const item = customPriceItem({ productId: "p1", name: "שוקולד מריר", supplierName: "ספק", option, price: 9.5 });
    const { lines } = addLine(addLine([], choc).lines, item);
    expect(lines).toHaveLength(2);
    expect(lines[1]!.unitPrice).toBe(9.5);
  });
});

describe("manual item category", () => {
  it("top-level categories window assigns no category", () => {
    expect(manualCategoryId([])).toBeUndefined();
    expect(manualCategoryId(["c-choc"])).toBeUndefined();
  });
  it("inside a sub-category assigns that sub-category", () => {
    expect(manualCategoryId(["c-choc", "c-dark"])).toBe("c-dark");
  });
});
