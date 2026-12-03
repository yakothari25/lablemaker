import assert from "node:assert/strict";
import { test } from "node:test";
import { code128, findProduct, parseCsv, parseQuantity, readCatalog, weightInGrams } from "../label.mjs";

test("quantities cover catalog units and reject unusable values", () => {
  for (const value of ["1 KG", "1 kilogram", "1 kilograms", "1000 GR", "1000 grm", "1000 grams"]) {
    assert.deepEqual(parseQuantity(value), { amount: 1000, unit: "g" }, value);
    assert.equal(weightInGrams(value), 1000);
  }
  for (const value of ["1L", "1 LTR", "1 liter", "1 litre", "1 litres", "1000ML"]) {
    assert.deepEqual(parseQuantity(value), { amount: 1000, unit: "ml" }, value);
    assert.ok(Number.isNaN(weightInGrams(value)));
  }
  for (const value of ["8 PIC", "8pcs", "8 pieces", "8 nos"]) {
    assert.deepEqual(parseQuantity(value), { amount: 8, unit: "piece" }, value);
  }
  for (const value of ["0 g", "-1 kg", "2", "2M", "2.5 pcs", "#N/A", "1e300 kg", ""]) {
    assert.equal(parseQuantity(value), null, value);
  }
});

test("normalized matching avoids ambiguous products and partial matches", () => {
  const first = { price: "10" };
  const second = { price: "20" };
  const catalog = new Map([["TEA 100G", first], ["Tea 100g", second]]);
  assert.equal(findProduct(catalog, "TEA 100G"), first);
  assert.equal(findProduct(catalog, "tea 100g"), undefined);
  assert.equal(findProduct(catalog, "Tea"), undefined);
});

test("CSV parsing preserves quoted commas, newlines, BOM and leading zero codes", () => {
  assert.deepEqual(parseCsv('\uFEFFName,Note\r\n"Tea, green","two\nlines with ""quotes"""\r\n'), [
    ["Name", "Note"], ["Tea, green", 'two\nlines with "quotes"'],
  ]);
  const catalog = readCatalog("NAME,Hindi,Itemcode,MRP,,,,Weight,,ID\nTea,चाय,00123,10,,,,100 g,,2", "products");
  assert.equal(catalog.get("Tea").itemCode, "00123");
});

test("spreadsheet placeholders and empty or HTML catalogs are rejected", () => {
  const text = "NAME,Hindi,Itemcode,MRP,,,,Weight,,ID\n#N/A,#N/A,#N/A,#N/A\nTea,#N/A,00123,10,,,,#N/A,,#N/A";
  const catalog = readCatalog(text, "products");
  assert.equal(catalog.size, 1);
  assert.equal(catalog.get("Tea").weight, "");
  assert.equal(catalog.get("Tea").nutritionId, "");
  assert.throws(() => readCatalog("NAME,Hindi,Itemcode,MRP", "products"), /no usable products/);
  assert.throws(() => readCatalog("ID,Energy", "nutrition"), /no nutrition IDs/);
  assert.throws(() => readCatalog("<!DOCTYPE html><html>Sign in</html>", "products"), /CSV export link/);
});

test("nutrition retains the existing missing-energy rule and numeric zero values", () => {
  const catalog = readCatalog("ID,Energy,Protein\n1,NA,0 g\n2,100 kcal,0 g\n3,,1 g", "nutrition");
  assert.deepEqual(catalog.get("1"), []);
  assert.deepEqual(catalog.get("3"), []);
  assert.deepEqual(catalog.get("2"), [["Energy", "100 kcal"], ["Protein", "0 g"]]);
});

test("barcodes support numeric and ASCII codes and reject unsupported input", () => {
  for (const value of ["00123456789", "1234", "12345", "ABC-123"]) {
    assert.match(code128(value), /^0{10}1[01]+10{10}$/);
  }
  assert.throws(() => code128("चाय"), /ASCII/);
  assert.throws(() => code128(""), /ASCII/);
});
