const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
const csvPath = path.join(root, "data/facilities_template.csv");
const outputPath = path.join(root, "data/facilities.json");
const headers = ["id", "district", "name_en", "name_kn", "type", "taluk", "phone", "hours", "free", "source", "last_verified"];

function parseCsv(text) {
  const rows = [];
  let row = [];
  let cell = "";
  let quoted = false;
  for (let index = 0; index < text.length; index += 1) {
    const character = text[index];
    if (character === '"' && quoted && text[index + 1] === '"') {
      cell += '"';
      index += 1;
    } else if (character === '"') quoted = !quoted;
    else if (character === "," && !quoted) {
      row.push(cell);
      cell = "";
    } else if ((character === "\n" || character === "\r") && !quoted) {
      if (character === "\r" && text[index + 1] === "\n") index += 1;
      row.push(cell);
      if (row.some(value => value.trim())) rows.push(row);
      row = [];
      cell = "";
    } else cell += character;
  }
  if (cell || row.length) {
    row.push(cell);
    if (row.some(value => value.trim())) rows.push(row);
  }
  return rows;
}

function validPhone(phone) {
  if (!phone) return true;
  let digits = phone.replace(/\D/g, "");
  if (digits.startsWith("91") && digits.length === 12) digits = digits.slice(2);
  return /^\d{3,4}$/.test(digits) || /^[6-9]\d{9}$/.test(digits) || /^0[1-9]\d{8,10}$/.test(digits);
}

function validDate(date) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
  const parsed = new Date(`${date}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === date;
}

const current = JSON.parse(fs.readFileSync(outputPath, "utf8"));
const [header, ...rows] = parseCsv(fs.readFileSync(csvPath, "utf8"));
if (headers.some((name, index) => header[index] !== name)) throw new Error(`CSV columns must be: ${headers.join(",")}`);
const facilities = rows.map((row, rowIndex) => {
  const record = Object.fromEntries(headers.map((name, index) => [name, (row[index] || "").trim()]));
  if (!record.id || !current.districts.some(item => item.id === record.district)) throw new Error(`CSV row ${rowIndex + 2}: id or district is invalid.`);
  if (!validPhone(record.phone)) throw new Error(`CSV row ${rowIndex + 2}: phone number is invalid.`);
  if (!["PHC", "CHC", "district_hospital", "taluk_hospital", "pharmacy", "health_office"].includes(record.type)) throw new Error(`CSV row ${rowIndex + 2}: facility type is invalid.`);
  if (!["true", "false"].includes(record.free.toLowerCase())) throw new Error(`CSV row ${rowIndex + 2}: free must be true or false.`);
  if (record.last_verified && !validDate(record.last_verified)) throw new Error(`CSV row ${rowIndex + 2}: last_verified must be a real date in YYYY-MM-DD format.`);
  return { ...record, phone: record.phone || null, free: record.free.toLowerCase() === "true", last_verified: record.last_verified || null };
});

const output = { ...current, facilities };
fs.writeFileSync(outputPath, `${JSON.stringify(output, null, 2)}\n`, "utf8");
console.log(`Wrote ${facilities.length} facilities to data/facilities.json`);
