import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { Window } from "happy-dom";
import * as labels from "../label.mjs";

const html = await readFile(new URL("../index.html", import.meta.url), "utf8");
const app = (await readFile(new URL("../app.mjs", import.meta.url), "utf8")).replace(/^import .*;\n/, "");
const products = "NAME,hindi name,Itemcode,DefaultMrp,Quantity,Sale price,Done,net Weight,Best before,nutritional id\n" +
  "MASALA  CHANA 250 GM,चना,00123456789,95,,,,250 GM,,2\n" +
  "OIL 6ML,तेल,00123456788,45,,,,6ML,,\n";
const nutrition = "ID,Energy,Protein\n2,446 KCAL,15 g\n";

async function start(t, { storage = {}, storageBlocked = false, fetchCatalog } = {}) {
  const window = new Window({ url: "https://example.test/lablemaker/", settings: {
    disableCSSFileLoading: true, disableJavaScriptFileLoading: true,
  }});
  t.after(() => window.happyDOM.abort());
  window.document.write(html);
  Object.assign(window, labels);
  for (const [key, value] of Object.entries(storage)) window.localStorage.setItem(key, value);
  if (storageBlocked) Object.defineProperty(window, "localStorage", { get() { throw new Error("Storage unavailable"); } });
  const requests = [];
  window.fetch = async url => {
    requests.push(url);
    const text = fetchCatalog ? await fetchCatalog(url) : String(url).includes("333238331") ? products : nutrition;
    return new Response(text, { headers: { "content-type": "text/csv" } });
  };
  window.HTMLCanvasElement.prototype.getContext = () => ({ fillRect() {} });
  window.eval(app);
  const field = name => window.document.querySelector("#label-form").elements.namedItem(name);
  const settle = () => new Promise(resolve => setTimeout(resolve, 10));
  const input = (name, value, event = "input") => {
    field(name).value = value;
    field(name).dispatchEvent(new window.Event(event, { bubbles: true }));
  };
  const loadFile = async (source, text) => {
    const input = window.document.querySelector(`[data-source="${source}"] input[type="file"]`);
    const transfer = new window.DataTransfer();
    transfer.items.add(new window.File([text], "catalog.csv", { type: "text/csv" }));
    input.files = transfer.files;
    input.dispatchEvent(new window.Event("change", { bubbles: true }));
    await settle();
  };
  await settle();
  return { window, field, input, requests, loadFile, settle };
}

test("a fresh visit loads both default catalogs and business prefills", async t => {
  const { window, field, requests } = await start(t);
  assert.equal(requests.length, 2);
  assert.equal(window.document.querySelectorAll("#products option").length, 2);
  assert.equal(window.document.querySelectorAll("#nutrition-ids option").length, 1);
  assert.equal(field("fssai").value, "11524078000275");
  assert.equal(field("udyam").value, "UDYAM-MH-20-0007607");
  assert.equal(field("seller").value, "Kalyan Enterprises");
  assert.ok(field("address").value);
  assert.ok(field("note").value);
});

test("saved links take precedence and blocked storage still permits defaults", async t => {
  const saved = await start(t, { storage: { "label-studio:products": "https://example.test/custom.csv" } });
  assert.ok(saved.requests.includes("https://example.test/custom.csv"));
  const blocked = await start(t, { storageBlocked: true });
  assert.equal(blocked.requests.length, 2);
});

test("product autofill handles case and spacing and preserves leading zero codes", async t => {
  const { field, input, loadFile, window } = await start(t);
  await loadFile("products", products);
  await loadFile("nutrition", nutrition);
  input("name", "  masala chana 250 gm  ");
  assert.equal(field("itemCode").value, "00123456789");
  assert.equal(field("hindiName").value, "चना");
  assert.equal(field("price").value, "95");
  assert.equal(field("weight").value, "250 GM");
  assert.equal(field("nutritionId").value, "2");
  assert.match(window.document.querySelector("#preview").textContent, /446 KCAL/);
});

test("change events select products and repeated selection preserves manual edits", async t => {
  const { field, input, loadFile } = await start(t);
  await loadFile("products", products);
  input("name", "MASALA  CHANA 250 GM", "change");
  assert.equal(field("price").value, "95");
  input("price", "100");
  input("name", "MASALA  CHANA 250 GM");
  assert.equal(field("price").value, "100");
});

test("catalog refresh preserves edits and removes stale autofilled values", async t => {
  const { field, input, loadFile } = await start(t);
  await loadFile("products", products);
  input("name", "MASALA  CHANA 250 GM");
  input("price", "100");
  await loadFile("products", products.replace(",95,", ",96,"));
  assert.equal(field("price").value, "100");
  await loadFile("products", products.split("\n").filter(line => !line.startsWith("MASALA")).join("\n"));
  assert.equal(field("itemCode").value, "");
  assert.equal(field("nutritionId").value, "");
  assert.equal(field("price").value, "100");
});

test("switching products updates all product fields and clears missing nutrition", async t => {
  const { field, input, loadFile } = await start(t);
  await loadFile("products", products);
  input("name", "MASALA  CHANA 250 GM");
  input("name", "OIL 6ML");
  assert.equal(field("price").value, "45");
  assert.equal(field("itemCode").value, "00123456788");
  assert.equal(field("nutritionId").value, "");
  input("name", "Custom product");
  assert.equal(field("itemCode").value, "");
});

test("catalog millilitre quantities validate and render a matching unit price", async t => {
  const { field, input, loadFile, window } = await start(t);
  await loadFile("products", products);
  input("name", "OIL 6ML");
  assert.equal(field("weight").validationMessage, "");
  assert.match(window.document.querySelector("#preview").textContent, /₹7\.500 per ml/);
});

test("failed and empty catalog replacements retain the working catalog", async t => {
  const { window, input, field, loadFile } = await start(t);
  await loadFile("products", products);
  await loadFile("products", products.split("\n")[0]);
  const status = window.document.querySelector('[data-source="products"] .status');
  assert.equal(status.dataset.error, "true");
  input("name", "MASALA  CHANA 250 GM");
  assert.equal(field("price").value, "95");
  await loadFile("products", 'a,b,c,d\n"unclosed');
  assert.equal(status.dataset.error, "true");
  assert.equal(field("price").value, "95");
});

test("a slow startup request cannot overwrite a later CSV selection", async t => {
  let finishStartup;
  const { window, loadFile, settle, input, field } = await start(t, { fetchCatalog: url => {
    if (String(url).includes("333238331")) return new Promise(resolve => { finishStartup = resolve; });
    return nutrition;
  }});
  await loadFile("products", products.replace(",95,", ",101,"));
  finishStartup(products);
  await settle();
  input("name", "MASALA  CHANA 250 GM");
  assert.equal(field("price").value, "101");
  assert.equal(window.document.querySelector('[data-source="products"] .status').textContent, "2 products loaded.");
});

test("a product typed while loading is filled after its catalog arrives", async t => {
  let finishStartup;
  const { input, field, settle } = await start(t, { fetchCatalog: url => {
    if (String(url).includes("333238331")) return new Promise(resolve => { finishStartup = resolve; });
    return nutrition;
  }});
  input("name", "masala chana 250 gm");
  finishStartup(products);
  await settle();
  assert.equal(field("price").value, "95");
});

test("date formats apply to the preview and every print copy while dates validate", async t => {
  const { window, input, field } = await start(t);
  input("name", "MASALA  CHANA 250 GM");
  input("batch", "TEST-001");
  input("manufactured", "2026-12-03");
  input("useBy", "2027-01-03");
  input("copies", "2");
  const preview = window.document.querySelector("#preview");
  assert.equal(field("dateFormat").value, "dd-mm-yyyy");
  assert.match(preview.textContent, /03\/12\/2026/);
  assert.match(preview.textContent, /03\/01\/2027/);
  let prints = 0;
  window.print = () => { prints++; };
  const form = window.document.querySelector("#label-form");
  // Happy DOM uses floating-point remainder for decimal steps. Real-browser
  // validation covers these fields, while this test exercises copy generation.
  for (const name of ["price", "width", "height"]) form.elements.namedItem(name).step = "any";
  form.dispatchEvent(new window.Event("submit", { bubbles: true, cancelable: true }));
  assert.equal(prints, 1, JSON.stringify([...form.elements].filter(el => el.validity && !el.validity.valid).map(el => [el.name, el.validationMessage])));
  const copies = window.document.querySelectorAll("#print-output .label");
  assert.equal(copies.length, 2);
  assert.match(copies[0].textContent, /00123456789/);
  assert.match(copies[0].textContent, /446 KCAL/);
  for (const copy of copies) {
    assert.match(copy.textContent, /03\/12\/2026/);
    assert.match(copy.textContent, /03\/01\/2027/);
  }
  window.dispatchEvent(new window.Event("afterprint"));
  assert.equal(window.document.querySelector("#print-output").children.length, 0);

  input("dateFormat", "mm-yy", "change");
  assert.match(preview.textContent, /MFG\. DATE12\/26/);
  assert.match(preview.textContent, /USE BY01\/27/);
  form.dispatchEvent(new window.Event("submit", { bubbles: true, cancelable: true }));
  assert.equal(prints, 2);
  for (const copy of window.document.querySelectorAll("#print-output .label")) {
    assert.match(copy.textContent, /MFG\. DATE12\/26/);
    assert.match(copy.textContent, /USE BY01\/27/);
  }
  window.dispatchEvent(new window.Event("afterprint"));

  input("dateFormat", "dd-mm-yyyy", "change");
  assert.match(preview.textContent, /03\/12\/2026/);
  assert.match(preview.textContent, /03\/01\/2027/);
  assert.equal(field("manufactured").value, "2026-12-03");
  assert.equal(field("useBy").value, "2027-01-03");
  input("dateFormat", "mm-yy", "change");
  input("useBy", "2026-12-02");
  form.dispatchEvent(new window.Event("submit", { bubbles: true, cancelable: true }));
  assert.equal(prints, 2);
  assert.match(field("useBy").validationMessage, /on or after/);
  input("useBy", "");
  assert.match(preview.textContent, /USE BY—/);
});
