const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
const en = JSON.parse(fs.readFileSync(path.join(root, "data/en.json"), "utf8"));
const kn = JSON.parse(fs.readFileSync(path.join(root, "data/kn.json"), "utf8"));
const symptoms = JSON.parse(fs.readFileSync(path.join(root, "data/symptoms.json"), "utf8"));
const facilities = JSON.parse(fs.readFileSync(path.join(root, "data/facilities.json"), "utf8"));
const districts = [
  "Bagalkote", "Ballari", "Belagavi", "Bengaluru Rural", "Bengaluru Urban", "Bidar",
  "Chamarajanagar", "Chikkaballapura", "Chikkamagaluru", "Chitradurga", "Dakshina Kannada",
  "Davanagere", "Dharwad", "Gadag", "Hassan", "Haveri", "Kalaburagi", "Kodagu", "Kolar",
  "Koppal", "Mandya", "Mysuru", "Raichur", "Ramanagara", "Shivamogga", "Tumakuru", "Udupi",
  "Uttara Kannada", "Vijayanagara", "Vijayapura", "Yadgir"
];
const errors = [];

function compareShape(english, kannada, currentPath) {
  const enIsArray = Array.isArray(english);
  const knIsArray = Array.isArray(kannada);
  if (enIsArray !== knIsArray) {
    errors.push(`${currentPath}: English and Kannada shapes differ.`);
    return;
  }
  if (enIsArray) {
    if (english.length !== kannada.length) errors.push(`${currentPath}: array lengths differ.`);
    english.forEach((value, index) => compareShape(value, kannada[index], `${currentPath}[${index}]`));
    return;
  }
  const enIsObject = english && typeof english === "object";
  const knIsObject = kannada && typeof kannada === "object";
  if (enIsObject !== knIsObject) {
    errors.push(`${currentPath}: English and Kannada shapes differ.`);
    return;
  }
  if (!enIsObject) return;
  for (const key of Object.keys(english)) {
    if (!(key in kannada)) errors.push(`${currentPath}.${key}: missing in kn.json`);
    else compareShape(english[key], kannada[key], `${currentPath}.${key}`);
  }
  for (const key of Object.keys(kannada)) {
    if (!(key in english)) errors.push(`${currentPath}.${key}: missing in en.json`);
  }
}

compareShape(en, kn, "content");
for (const problem of symptoms.problems) {
  for (const question of problem.questions) {
    for (const [language, dictionary] of [["en", en], ["kn", kn]]) {
      if (!dictionary.symptomQuestions?.[question.id]) errors.push(`${language}: missing question ${question.id}`);
    }
      if (!["red-flag", "amber-flag", "home-care"].includes(question.flag)) errors.push(`Invalid flag: ${problem.id}/${question.id}`);
      if (!["red", "amber", "green"].includes(question.severity)) errors.push(`Invalid severity: ${problem.id}/${question.id}`);
      if (question.no_severity && !["red", "amber"].includes(question.no_severity)) errors.push(`Invalid no-answer severity: ${problem.id}/${question.id}`);
  }
  for (const level of ["green", "amber", "red"]) {
    for (const [language, dictionary] of [["en", en], ["kn", kn]]) {
      const advice = dictionary.symptomAdvice?.[problem.id]?.[level];
      if (!advice || !advice.steps?.length || !advice.sms) errors.push(`${language}: missing ${level} advice for ${problem.id}`);
    }
  }
}
if (facilities.districts.length !== 31 || districts.some(name => !facilities.districts.some(district => district.name_en === name))) {
  errors.push("facilities.json must include all 31 Karnataka districts.");
}
for (const district of facilities.districts) {
  for (const type of ["district_hospital", "health_office"]) {
    const hasRecord = facilities.facilities.some(record => record.district === district.id && record.type === type);
    const hasTemplate = facilities.required_facility_templates.some(template => template.type === type);
    if (!hasRecord && !hasTemplate) errors.push(`${district.id}: missing required ${type} entry.`);
  }
}
const facilityIds = facilities.facilities.map(facility => facility.id);
if (new Set(facilityIds).size !== facilityIds.length) errors.push("Facility ids must be unique.");
for (const facility of facilities.facilities) {
  for (const field of ["id", "district", "name_en", "name_kn", "type", "taluk", "phone", "hours", "free", "source", "last_verified"]) {
    if (!(field in facility)) errors.push(`${facility.id || "facility"}: missing ${field}.`);
  }
  if (!facilities.districts.some(district => district.id === facility.district)) errors.push(`${facility.id}: unknown district.`);
  if (facility.phone && !isValidPhone(facility.phone)) errors.push(`${facility.id}: invalid phone number.`);
}
if (!isValidPhone("108") || !isValidPhone("9876543210") || !isValidPhone("08012345678")) errors.push("Valid mobile, landline, or helpline phone was rejected.");
if (isValidPhone("0000000000") || isValidPhone("12345") || isValidPhone("5555555555")) errors.push("Invalid phone number was accepted.");

function isValidPhone(phone) {
  let digits = String(phone).replace(/\D/g, "");
  if (digits.startsWith("91") && digits.length === 12) digits = digits.slice(2);
  return /^\d{3,4}$/.test(digits) || /^[6-9]\d{9}$/.test(digits) || /^0[1-9]\d{8,10}$/.test(digits);
}

if (errors.length) {
  console.error(errors.join("\n"));
  process.exitCode = 1;
} else {
  console.log("Translations, symptom content, districts, and facility phones are valid.");
}
