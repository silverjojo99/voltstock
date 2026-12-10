import { LCD_RAW } from "./lcdCompatibilityData.js";

const SECTION_NAME = {
  SAMSUNG: "Samsung",
  OPPO: "OPPO / Realme",
  VIVO: "Vivo",
  XIAOMI: "Xiaomi",
  HONOR: "Honor / Huawei",
  INFINIX: "Infinix / Tecno / Itel",
  ITEL: "Itel",
  ONEPLUS: "OnePlus",
  IPHONE: "iPhone",
  AUTRES: "Other",
};

const SECTION_DEFAULT_PREFIX = {
  SAMSUNG: "Samsung",
  OPPO: "OPPO",
  VIVO: "Vivo",
  XIAOMI: "Xiaomi",
  HONOR: "Huawei",
  INFINIX: "Infinix",
  ITEL: "Itel",
  ONEPLUS: "OnePlus",
  IPHONE: "",
  AUTRES: "",
};

function expandModel(raw, section) {
  const model = raw.replace(/\s+/g, " ").trim();
  let match = /^(SA|VV|IN|TE|IT|1\+|X RM|X POCO|X|H HN|H|OP) (.+)$/.exec(model);
  if (!match) {
    if (/^IPHONE/i.test(model)) return `iPhone ${model.replace(/^IPHONE\s*/i, "")}`;
    return [SECTION_DEFAULT_PREFIX[section], model].filter(Boolean).join(" ");
  }

  const [, prefix, rest] = match;
  if (prefix === "SA") return `Samsung ${rest}`;
  if (prefix === "VV") return `Vivo ${rest}`;
  if (prefix === "IN") return `Infinix ${rest}`;
  if (prefix === "TE") return `Tecno ${rest}`;
  if (prefix === "IT") return `Itel ${rest}`;
  if (prefix === "1+") return `OnePlus ${rest}`;
  if (prefix === "X RM") return `Redmi ${rest}`;
  if (prefix === "X POCO") return `Poco ${rest}`;
  if (prefix === "X") return `Xiaomi ${rest}`;
  if (prefix === "H HN") return `Honor ${rest}`;
  if (prefix === "H") return /^X\d|^MAGIC/i.test(rest) ? `Honor ${rest}` : `Huawei ${rest}`;
  if (prefix === "OP") {
    const realme = /^RL (.+)$/.exec(rest);
    if (realme) return `Realme ${realme[1]}`;
    if (/^(NARZO|NOTE|C\d)/.test(rest)) return `Realme ${rest}`;
    return `OPPO ${rest}`;
  }
  return model;
}

function normalize(value) {
  return value.toLowerCase().replace(/[^a-z0-9]/g, "");
}

const seenGroups = new Set();

export const LCD_COMPATIBILITY_GROUPS = LCD_RAW.split(/\r?\n/).flatMap((line, index) => {
  const fields = line.trim().split("|");
  if (fields.length < 6) return [];

  const [section, rawName, rawModels, rawType, rawGrade, rawSpec] = fields.map((field) => field.trim());
  const models = [...new Set(rawModels.split(/,\s*/).filter(Boolean).map((model) => expandModel(model, section)))];
  const key = [section, rawName, rawModels, rawType, rawGrade, rawSpec].join("|");
  if (!models.length || seenGroups.has(key)) return [];
  seenGroups.add(key);

  return [{
    id: `${section}-${index}`,
    brand: SECTION_NAME[section] || section,
    name: rawName,
    models,
    searchTerms: [rawName, ...models, rawModels].map(normalize),
    type: rawType,
    grade: rawGrade,
    spec: rawSpec,
  }];
});

export function findCompatibleLcds(query) {
  const tokens = query.toLowerCase().split(/[^a-z0-9]+/).filter((token) => token.length > 1).map(normalize);
  if (!tokens.length) return [];

  return LCD_COMPATIBILITY_GROUPS.filter((group) =>
    tokens.every((token) => group.searchTerms.some((term) => term.includes(token)))
  );
}
