import { describe, expect, it } from "vitest";
import { discardPending, publishPending, sellableProducts, type Product } from "./catalog";

const base: Product = {
  id: "p",
  name: "שוקולד",
  categoryId: "c",
  icon: "chocolate",
  status: "active",
  options: [{ id: "o", label: "100 גרם", price: 10, stock: 5, active: true, pendingPrice: 12 }],
};

describe("catalog drafts", () => {
  it("a pending price does not reach the register until published", () => {
    expect(sellableProducts([base])[0]!.options[0]!.price).toBe(10);
    expect(publishPending([base])[0]!.options[0]!.price).toBe(12);
    expect(publishPending([base])[0]!.options[0]!.pendingPrice).toBeUndefined();
  });

  it("discarding a draft keeps the live price", () => {
    const after = discardPending([base], "p")[0]!.options[0]!;
    expect(after.price).toBe(10);
    expect(after.pendingPrice).toBeUndefined();
  });

  it("draft, inactive and archived products are hidden from the register", () => {
    for (const status of ["draft", "inactive", "archived"] as const) {
      expect(sellableProducts([{ ...base, status }])).toHaveLength(0);
    }
  });

  it("an inactive sale option is hidden while the product stays", () => {
    const p: Product = {
      ...base,
      options: [...base.options, { id: "o2", label: "500 גרם", price: 40, stock: 1, active: false }],
    };
    expect(sellableProducts([p])[0]!.options.map((o) => o.id)).toEqual(["o"]);
  });
});
