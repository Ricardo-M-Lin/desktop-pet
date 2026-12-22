"use strict";

/**
 * 全身模型资产的静态验收。
 *
 *   node scripts/validate-fullbody-rig.js
 *   node scripts/validate-fullbody-rig.js --json
 *
 * 检查 23 个 768×768 图层、manifest、半身版未被覆盖、
 * 以及没有生成任何 model3.json / .moc3。
 */

const fs = require("node:fs");
const path = require("node:path");

const ROOT = path.resolve(__dirname, "..");
const FULL_DIR = path.join(ROOT, "src", "chat", "assets", "live2d", "eri_call_fullbody");
const FULL_MANIFEST = path.join(FULL_DIR, "eri-layer-manifest.json");
const BUST_DIR = path.join(ROOT, "src", "chat", "assets", "live2d", "eri_call_bust");
const BUST_MANIFEST = path.join(BUST_DIR, "eri-layer-manifest.json");

const jsonOnly = process.argv.includes("--json");
const results = [];
const check = (name, ok, detail = "") => {
  results.push({ name, ok: Boolean(ok), detail: String(detail) });
  return Boolean(ok);
};

function pngSize(file) {
  try {
    const buffer = fs.readFileSync(file);
    if (buffer.length < 24) return null;
    if (buffer.subarray(0, 8).toString("hex") !== "89504e470d0a1a0a") return null;
    if (buffer.subarray(12, 16).toString("ascii") !== "IHDR") return null;
    return { width: buffer.readUInt32BE(16), height: buffer.readUInt32BE(20) };
  } catch {
    return null;
  }
}

let manifest = null;
try {
  manifest = JSON.parse(fs.readFileSync(FULL_MANIFEST, "utf8"));
} catch (error) {
  check("fullbody manifest readable", false, error.message);
}

let layers = [];
if (manifest) {
  layers = Array.isArray(manifest.layers) ? manifest.layers : [];
  check("fullbody manifest readable", true, path.relative(ROOT, FULL_MANIFEST));
  check("type is layered-rig", manifest.type === "layered-rig", manifest.type);
  check("canvas is 768x768", manifest.canvas && manifest.canvas.width === 768 && manifest.canvas.height === 768, JSON.stringify(manifest.canvas));
  check("23 layers", layers.length === 23, layers.length);
  check("requiredRoles includes face/bottomwear", Array.isArray(manifest.requiredRoles) && manifest.requiredRoles.includes("face") && manifest.requiredRoles.includes("bottomwear"), JSON.stringify(manifest.requiredRoles));
  check("headPivot valid", Array.isArray(manifest.headPivot) && manifest.headPivot.length === 2 && manifest.headPivot.every((v) => v >= 0 && v <= 1), JSON.stringify(manifest.headPivot));
  check("features.blink disabled", Boolean(manifest.features && manifest.features.blink === false), JSON.stringify(manifest.features));
  check("features.eyeFollow disabled", Boolean(manifest.features && manifest.features.eyeFollow === false));
  check("features.mouthOpen enabled", Boolean(manifest.features && manifest.features.mouthOpen === true));
  check("eyes left/right metadata", Boolean(manifest.eyes && manifest.eyes.left && manifest.eyes.right && manifest.eyes.left.lid && manifest.eyes.right.lid));
  check("mouth open metadata", Boolean(manifest.mouth && manifest.mouth.open && manifest.mouth.openImage));

  const categories = {};
  const groups = {};
  const zValues = [];
  let missing = [];
  let wrongSize = [];
  for (const layer of layers) {
    categories[layer.category] = (categories[layer.category] || 0) + 1;
    groups[layer.group] = (groups[layer.group] || 0) + 1;
    zValues.push(layer.z);
    const file = path.join(FULL_DIR, layer.file || "");
    if (!fs.existsSync(file)) {
      missing.push(layer.file);
      continue;
    }
    const size = pngSize(file);
    if (!size || size.width !== 768 || size.height !== 768) {
      wrongSize.push(`${layer.file}:${size ? `${size.width}x${size.height}` : "not-png"}`);
    }
  }
  check("all fullbody layer files exist", missing.length === 0, missing.join(", "));
  check("all fullbody layers are 768x768 PNG", wrongSize.length === 0, wrongSize.join(", "));
  check("category counts body/head/hair/eyes/mouth/accessory", JSON.stringify(categories), JSON.stringify(categories));
  check(
    "category counts exact",
    categories.body === 5 && categories.head === 6 && categories.hair === 2 && categories.eyes === 6 && categories.mouth === 1 && categories.accessory === 3,
    JSON.stringify(categories),
  );
  check("transform groups exact", groups.body === 8 && groups.head === 15, JSON.stringify(groups));
  check("z values unique", new Set(zValues).size === 23);
  check("groups summary sums to 23", manifest.groups && Object.values(manifest.groups).reduce((sum, ids) => sum + ids.length, 0) === 23);

  if (manifest.mouth && manifest.mouth.openImage) {
    const mouthPath = path.join(FULL_DIR, manifest.mouth.openImage);
    const size = pngSize(mouthPath);
    check("mouth_open.png exists", Boolean(size), manifest.mouth.openImage);
    check("mouth_open.png is 16x14", Boolean(size && size.width === 16 && size.height === 14), size ? `${size.width}x${size.height}` : "missing");
  }
}

const fullModelFiles = fs.readdirSync(FULL_DIR).filter((name) => name === "model3.json" || name.endsWith(".moc3"));
check("no model files in fullbody dir", fullModelFiles.length === 0, fullModelFiles.join(", "));

let bust = null;
try {
  bust = JSON.parse(fs.readFileSync(BUST_MANIFEST, "utf8"));
} catch {}
check("halfbody manifest still exists", Boolean(bust));
check("halfbody still has 10 layers", Boolean(bust && Array.isArray(bust.layers) && bust.layers.length === 10), bust ? bust.layers.length : "missing");
if (bust && Array.isArray(bust.layers)) {
  const missing = bust.layers.filter((layer) => !fs.existsSync(path.join(BUST_DIR, layer.file || "")));
  check("halfbody layer files still exist", missing.length === 0, missing.map((layer) => layer.file).join(", "));
}

const failed = results.filter((item) => !item.ok);
const payload = {
  ok: failed.length === 0,
  summary: { total: results.length, failed: failed.length },
  fullbody: {
    canvas: manifest ? manifest.canvas : null,
    layerCount: layers.length,
    categories: layers.reduce((acc, layer) => {
      acc[layer.category] = (acc[layer.category] || 0) + 1;
      return acc;
    }, {}),
    headPivot: manifest ? manifest.headPivot : null,
    features: manifest ? manifest.features : null,
  },
  checks: results,
};

if (jsonOnly) {
  console.log(JSON.stringify(payload, null, 2));
} else {
  for (const item of results) {
    console.log(`${item.ok ? "PASS" : "FAIL"}  ${item.name}${item.detail ? "  -> " + item.detail : ""}`);
  }
  console.log("");
  console.log(`fullbody: ${layers.length} layers, canvas ${manifest && manifest.canvas ? `${manifest.canvas.width}x${manifest.canvas.height}` : "?"}`);
  console.log(`result: ${failed.length === 0 ? "OK" : failed.length + " FAILED"}`);
}

process.exitCode = failed.length === 0 ? 0 : 1;
