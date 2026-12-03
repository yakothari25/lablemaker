import { code128, findProduct, normalizeProductName, parseQuantity, readCatalog } from "./label.mjs";

const form = document.querySelector("#label-form");
const field = name => form.elements.namedItem(name);
const preview = document.querySelector("#preview");
const surface = document.querySelector("#preview-surface");
const printOutput = document.querySelector("#print-output");
const pageSize = document.querySelector("#page-size");
const labelStatus = document.querySelector("#label-status");
const catalogs = { products: new Map(), nutrition: new Map() };
const unitPriceFormat = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 3, minimumFractionDigits: 3 });

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
}

function status(node, message, error = false) {
  node.textContent = message;
  node.dataset.error = String(error);
}

function dateLabel(value, format) {
  if (format === "mm-yy" && value) {
    const [year, month] = value.split("-");
    return month + "/" + year.slice(-2);
  }
  return value.split("-").reverse().join("/");
}

function renderLabel(label, values, barcode) {
  const head = element("header", "label-head");
  const hindi = element("p", "label-hindi", values.hindiName);
  hindi.lang = "hi";
  head.append(element("p", "label-name", values.name || "Product name"), hindi);

  const details = element("div", "label-details");
  const left = element("div", "label-left");
  const nutrients = catalogs.nutrition.get(values.nutritionId);
  const note = values.note;
  if (nutrients?.length) {
    const table = element("table", "label-nutrition");
    table.append(element("caption", "", "Nutritional information (approx.) per 100 g"));
    const rows = table.createTBody();
    for (const [name, value] of nutrients) {
      const row = rows.insertRow();
      const heading = element("th", "", name);
      heading.scope = "row";
      row.append(heading, element("td", "", value));
    }
    left.append(table);
  }
  if (note) left.append(element("p", "label-note", note));

  const right = element("div", "label-right");
  const quantity = parseQuantity(values.weight);
  const price = values.price === "" ? NaN : Number(values.price);
  const unitPrice = quantity && Number.isFinite(price / quantity.amount)
    ? "₹" + unitPriceFormat.format(price / quantity.amount) + " per " + quantity.unit : "—";
  const priceBlock = element("p", "");
  for (const line of [
    "NET QTY · " + (values.weight || "—"),
    "MRP · " + (Number.isFinite(price) ? "₹" + price.toFixed(2) : "—"),
    "(including GST)",
    "USP · " + unitPrice,
  ]) priceBlock.append(element("span", "", line));
  right.append(priceBlock);
  for (const [title, value] of [
    ["BATCH NO.", values.batch],
    ["MFG. DATE", dateLabel(values.manufactured, values.dateFormat)],
    ["USE BY", dateLabel(values.useBy, values.dateFormat)],
  ]) {
    const block = element("p", "");
    block.append(element("strong", "", title), element("span", "", value || "—"));
    right.append(block);
  }
  details.append(left, right);

  const barcodeBox = element("div", "label-barcode");
  const canvas = element("canvas");
  canvas.setAttribute("aria-hidden", "true");
  barcodeBox.append(canvas, element("p", "label-code", values.itemCode || "Item code"));
  if (barcode) {
    const pixelsPerModule = 8;
    canvas.width = barcode.length * pixelsPerModule;
    canvas.height = 128;
    const context = canvas.getContext("2d");
    context.fillStyle = "#fff";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.fillStyle = "#000";
    for (let i = 0; i < barcode.length; i++) {
      if (barcode[i] === "1") context.fillRect(i * pixelsPerModule, 0, pixelsPerModule, canvas.height);
    }
  }

  const footer = element("footer", "label-footer");
  for (const [title, value] of [["UDYAM NO.", values.udyam], ["FSSAI LICENCE NO.", values.fssai]]) {
    const registration = element("p");
    registration.append(element("strong", "", title), document.createElement("br"), value || "—");
    footer.append(registration);
  }
  const marketer = [
    values.seller && "MKT BY " + values.seller,
    values.address,
    values.email && "Email " + values.email,
    values.phone && "Customer care " + values.phone,
  ].filter(Boolean).join("\n");
  if (marketer) footer.append(element("p", "marketer", marketer));
  label.replaceChildren(head, details, barcodeBox, footer);
}

function getDimensions() {
  const width = field("width");
  const height = field("height");
  return {
    width: width.validity.valid ? width.valueAsNumber : 56,
    height: height.validity.valid ? height.valueAsNumber : 76,
  };
}

function fitPreview() {
  const style = getComputedStyle(surface);
  const inset = parseFloat(style.paddingLeft) + parseFloat(style.paddingRight);
  const verticalInset = parseFloat(style.paddingTop) + parseFloat(style.paddingBottom);
  const scale = Math.max(0, Math.min(1, (surface.clientWidth - inset) / preview.offsetWidth, 400 / preview.offsetHeight));
  surface.style.setProperty("--preview-scale", scale);
  surface.style.height = Math.ceil(preview.offsetHeight * scale + verticalInset) + "px";
}

function updatePreview() {
  const values = Object.fromEntries(Array.from(new FormData(form), ([name, value]) => [name, value.trim()]));
  const { width, height } = getDimensions();
  preview.style.setProperty("--label-width", width + "mm");
  preview.style.setProperty("--label-height", height + "mm");
  field("weight").setCustomValidity(values.weight && !parseQuantity(values.weight)
    ? "Enter a positive quantity in g, kg, ml, litres or pieces." : "");
  field("name").setCustomValidity(field("name").value && !values.name ? "Enter a product name." : "");
  for (const name of ["batch", "udyam"]) {
    field(name).setCustomValidity(field(name).value && !values[name] ? "Enter a value." : "");
  }
  field("useBy").setCustomValidity(values.useBy && values.manufactured && field("useBy").valueAsNumber < field("manufactured").valueAsNumber
    ? "The use-by date must be on or after the manufacture date." : "");
  field("nutritionId").setCustomValidity(values.nutritionId && !catalogs.nutrition.has(values.nutritionId)
    ? "Load the nutrition CSV and enter a matching ID, or clear this field." : "");
  let barcode = "";
  let barcodeError = "";
  if (field("itemCode").value) {
    try {
      barcode = code128(values.itemCode);
    } catch (error) {
      barcodeError = error.message;
    }
  }
  renderLabel(preview, values, barcode);
  fitPreview();
  if (barcode && 0.95 * (width - 6) / barcode.length < 0.19) {
    barcodeError = "The barcode is too dense for this label. Use a shorter item code or a wider label.";
  }
  field("itemCode").setCustomValidity(barcodeError);
  const overflow = [preview, ...preview.querySelectorAll(".label-left, .label-right")].some(
    part => part.scrollHeight > part.clientHeight + 1 || part.scrollWidth > part.clientWidth + 1,
  );
  const error = barcodeError || (overflow ? "Some label text does not fit. Increase the label size or shorten the text." : "");
  status(labelStatus, error, Boolean(error));
  return { values, barcode, width, height, error };
}

let autofilled = null;
let autofilledName = "";
function selectProduct() {
  const name = normalizeProductName(field("name").value);
  const product = findProduct(catalogs.products, field("name").value);
  if (product === autofilled) return;
  if (product) {
    for (const [key, value] of Object.entries(product)) {
      if (name !== autofilledName || !autofilled || field(key).value === autofilled[key]) field(key).value = value;
    }
  } else if (autofilled) {
    for (const [name, value] of Object.entries(autofilled)) {
      if (field(name).value === value) field(name).value = "";
    }
  }
  autofilled = product;
  autofilledName = product ? name : "";
}

function updateFromField({ target }) {
  if (target.form !== form) return;
  if (target === field("name")) selectProduct();
  updatePreview();
}
document.addEventListener("input", updateFromField);
document.addEventListener("change", updateFromField);

form.addEventListener("invalid", ({ target }) => {
  const details = target.closest("details");
  if (details) details.open = true;
}, true);

form.addEventListener("submit", event => {
  event.preventDefault();
  const { values, barcode, width, height, error } = updatePreview();
  if (!form.reportValidity() || error) return;
  pageSize.textContent = `@page { size: ${width}mm ${height}mm; margin: 0; }`;
  printOutput.style.setProperty("--label-width", width + "mm");
  printOutput.style.setProperty("--label-height", height + "mm");
  const pages = document.createDocumentFragment();
  for (let i = 0; i < Number(values.copies); i++) {
    const label = element("article", "label");
    renderLabel(label, values, barcode);
    pages.append(label);
  }
  printOutput.replaceChildren(pages);
  window.print();
});
window.addEventListener("afterprint", () => printOutput.replaceChildren());

for (const sourceForm of document.querySelectorAll(".source-form")) {
  const source = sourceForm.dataset.source;
  const sourceStatus = sourceForm.querySelector(".status");
  const list = document.querySelector(source === "products" ? "#products" : "#nutrition-ids");
  const urlField = sourceForm.elements.namedItem("url");
  const fileInput = sourceForm.elements.namedItem("file");
  const storageKey = "label-studio:" + source;
  let requestNumber = 0;

  async function load(read, storedUrl) {
    const request = ++requestNumber;
    status(sourceStatus, "Loading…");
    try {
      const catalog = readCatalog(await read(), source);
      if (request !== requestNumber) return;
      catalogs[source] = catalog;
      const options = document.createDocumentFragment();
      for (const key of catalog.keys()) {
        const option = element("option");
        option.value = key;
        options.append(option);
      }
      list.replaceChildren(options);
      if (source === "products") selectProduct();
      const itemType = source === "products" ? "product" : "nutrition ID";
      let message = `${catalog.size} ${itemType}${catalog.size === 1 ? "" : "s"} loaded.`;
      try {
        if (storedUrl) localStorage.setItem(storageKey, storedUrl);
        else localStorage.removeItem(storageKey);
      } catch {
        if (storedUrl) message += " This browser could not save the link.";
      }
      status(sourceStatus, message);
      updatePreview();
    } catch (error) {
      if (request === requestNumber) status(sourceStatus, error.message, true);
    }
  }

  function loadLink() {
    const url = urlField.value.trim();
    load(async () => {
      if (!url.startsWith("https://")) throw new Error("Enter an HTTPS CSV export link.");
      try {
        const response = await fetch(url, { credentials: "omit", signal: AbortSignal.timeout(15000) });
        if (!response.ok || response.headers.get("content-type")?.includes("text/html")) throw new Error();
        return await response.text();
      } catch {
        throw new Error("This link could not be loaded. Download the sheet as CSV and choose the file here.");
      }
    }, url);
  }

  sourceForm.addEventListener("submit", event => {
    event.preventDefault();
    loadLink();
  });
  fileInput.addEventListener("change", () => {
    const file = fileInput.files[0];
    if (file) load(() => file.text(), "");
    fileInput.value = "";
  });
  try {
    urlField.value = localStorage.getItem(storageKey) || urlField.defaultValue;
  } catch {
    // Links can still be entered and loaded when browser storage is unavailable.
  }
  if (urlField.value) loadLink();
}

const today = new Date();
field("manufactured").value = [
  today.getFullYear(),
  String(today.getMonth() + 1).padStart(2, "0"),
  String(today.getDate()).padStart(2, "0"),
].join("-");
new ResizeObserver(fitPreview).observe(surface);
updatePreview();
