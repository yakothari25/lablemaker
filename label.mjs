const patterns = (
  "11011001100 11001101100 11001100110 10010011000 10010001100 10001001100 10011001000 10011000100 10001100100 " +
  "11001001000 11001000100 11000100100 10110011100 10011011100 10011001110 10111001100 10011101100 10011100110 " +
  "11001110010 11001011100 11001001110 11011100100 11001110100 11101101110 11101001100 11100101100 11100100110 " +
  "11101100100 11100110100 11100110010 11011011000 11011000110 11000110110 10100011000 10001011000 10001000110 " +
  "10110001000 10001101000 10001100010 11010001000 11000101000 11000100010 10110111000 10110001110 10001101110 " +
  "10111011000 10111000110 10001110110 11101110110 11010001110 11000101110 11011101000 11011100010 11011101110 " +
  "11101011000 11101000110 11100010110 11101101000 11101100010 11100011010 11101111010 11001000010 11110001010 " +
  "10100110000 10100001100 10010110000 10010000110 10000101100 10000100110 10110010000 10110000100 10011010000 " +
  "10011000010 10000110100 10000110010 11000010010 11001010000 11110111010 11000010100 10001111010 10100111100 " +
  "10010111100 10010011110 10111100100 10011110100 10011110010 11110100100 11110010100 11110010010 11011011110 " +
  "11011110110 11110110110 10101111000 10100011110 10001011110 10111101000 10111100010 11110101000 11110100010 " +
  "10111011110 10111101110 11101011110 11110101110 11010000100 11010010000 11010011100 1100011101011"
).split(" ");

export function code128(value) {
  if (!/^[ -~]+$/.test(value)) {
    throw new Error("Use printable ASCII characters in the item code.");
  }
  const numeric = /^\d{4,}$/.test(value);
  let symbols = [104, ...Array.from(value, char => char.charCodeAt(0) - 32)];
  if (numeric) {
    const odd = value.length % 2;
    const pairs = value.slice(odd).match(/\d{2}/g).map(Number);
    symbols = odd ? [104, value.charCodeAt(0) - 32, 99, ...pairs] : [105, ...pairs];
  }
  const checksum = symbols.reduce((sum, symbol, position) => sum + symbol * (position || 1), 0);
  return "0".repeat(10) + [...symbols, checksum % 103, 106].map(symbol => patterns[symbol]).join("") + "0".repeat(10);
}

export function weightInGrams(weight) {
  const match = /^(\d+(?:\.\d+)?|\.\d+)\s*(kg|g|gm|grm|grams?|kilograms?)$/i.exec(weight.trim());
  if (!match) return NaN;
  return Number(match[1]) * (/^(kg|kilogram)/i.test(match[2]) ? 1000 : 1);
}

export function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = "";
  let quoted = false;
  text = text.replace(/^\uFEFF/, "");
  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (char === '"' && quoted && text[i + 1] === '"') {
      field += char;
      i++;
    } else if (char === '"' && (quoted || field === "")) {
      quoted = !quoted;
    } else if (!quoted && (char === "," || char === "\n" || char === "\r")) {
      row.push(field.trim());
      field = "";
      if (char !== ",") {
        if (row.some(Boolean)) rows.push(row);
        row = [];
        if (char === "\r" && text[i + 1] === "\n") i++;
      }
    } else {
      field += char;
    }
  }
  if (quoted) throw new Error("The CSV contains an unclosed quoted field.");
  row.push(field.trim());
  if (row.some(Boolean)) rows.push(row);
  return rows;
}

export function readCatalog(text, source) {
  const [header, ...rows] = parseCsv(text);
  if (!header) throw new Error("The CSV is empty.");
  if (source === "products") {
    if (header.length < 4) throw new Error("Expected the product sheet with at least four columns.");
    return new Map(rows.filter(row => row[0]).map(row => [row[0], {
      hindiName: row[1] ?? "", itemCode: row[2] ?? "", price: row[3] ?? "",
      weight: row[7] ?? "", nutritionId: row[9] ?? "",
    }]));
  }
  const id = header.findIndex(column => column.toLowerCase() === "id");
  if (id < 0) throw new Error("The nutrition CSV needs an ID column.");
  return new Map(rows.filter(row => row[id]).map(row => {
    const entries = header.map((column, index) => [column, row[index] ?? ""]);
    const energy = entries.find(([column]) => column.toLowerCase() === "energy")?.[1];
    const nutrients = energy && !/^(?:na|n\/a|null|none)$/i.test(energy)
      ? entries.filter(([column, value], index) => index !== id && column && value && !/^(?:na|n\/a|null|none)$/i.test(value))
      : [];
    return [row[id], nutrients];
  }));
}
