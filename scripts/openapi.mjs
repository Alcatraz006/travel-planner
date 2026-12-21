// Offline toolchain: existing eslint dependency's locked parser/validator.
// No new package installation or unreviewed dependency resolution.
import { createRequire } from "node:module";
import { readFileSync, writeFileSync } from "node:fs";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
const root = new URL("../", import.meta.url);
const require = createRequire(import.meta.url);
const locked = createRequire(require.resolve("eslint/package.json"));
assert.equal(require("eslint/package.json").version, "9.39.5");
assert.equal(locked("js-yaml/package.json").version, "4.3.3");
assert.equal(locked("ajv/package.json").version, "6.15.0");
const { load } = locked("js-yaml");
const Ajv = locked("ajv");
const doc = load(readFileSync(new URL("docs/technical/Travel-Planner-OpenAPI-v0.1.yaml", root), "utf8"));
const schemas = doc.components.schemas;
assert.equal(doc.openapi, "3.1.0");
assert.equal(doc.servers[0].url, "/api/v1");
function resolve(ref) {
  assert.match(ref, /^#\//, "External references forbidden");
  return ref.slice(2).split("/").reduce((o, p) => {
    const key = p.replace(/~1/g, "/").replace(/~0/g, "~");
    assert(o && Object.hasOwn(o, key), "Missing reference: " + ref);
    return o[key];
  }, doc);
}
function walk(x, visit) {
  if (x && typeof x === "object") {
    visit(x);
    for (const v of Object.values(x)) walk(v, visit);
  }
}
walk(doc, x => { if (x.$ref) resolve(x.$ref); });
const supported = new Set("type format properties required additionalProperties minLength maxLength anyOf oneOf allOf $ref minimum maximum items maxItems minItems enum description const uniqueItems pattern".split(" "));
function schemaSubset(s) {
  for (const k of Object.keys(s)) assert(supported.has(k), "Unsupported schema keyword: " + k);
  for (const sub of Object.values(s.properties ?? {})) schemaSubset(sub);
  for (const k of ["oneOf", "anyOf", "allOf"]) for (const sub of s[k] ?? []) schemaSubset(sub);
  if (s.items) schemaSubset(s.items);
  if (typeof s.additionalProperties === "object") schemaSubset(s.additionalProperties);
}
// Current schemas use only the checked common draft-07/2020-12 subset;
// reject new keywords rather than silently pretending full 3.1 support.
const rewritten = JSON.parse(JSON.stringify(schemas).replaceAll("#/components/schemas/", "#/definitions/"));
const ajv = new Ajv({ allErrors: true, format: "full", strictKeywords: true, schemaId: "auto" });
for (const s of Object.values(schemas)) schemaSubset(s);
const validators = {};
for (const name of Object.keys(schemas)) validators[name] = ajv.compile({ definitions: rewritten, $ref: "#/definitions/" + name });
function type(s) {
  if (s.$ref) return s.$ref.split("/").at(-1);
  if ("const" in s) return JSON.stringify(s.const);
  if (s.enum) return s.enum.map(v => JSON.stringify(v)).join(" | ");
  if (s.oneOf || s.anyOf) return "(" + (s.oneOf ?? s.anyOf).map(type).join(" | ") + ")";
  if (s.allOf) return "(" + s.allOf.map(type).join(" & ") + ")";
  if (s.type === "object") return "{ " + Object.entries(s.properties ?? {}).map(([k, v]) =>
    JSON.stringify(k) + (s.required?.includes(k) ? "" : "?") + ": " + type(v) + ";"
  ).join(" ") + " }";
  if (s.type === "array") return "Array<" + type(s.items) + ">";
  if (["number", "integer"].includes(s.type)) return "number";
  if (["string", "boolean", "null"].includes(s.type)) return s.type;
  throw new Error("Unsupported type: " + JSON.stringify(s));
}
const ops = new Set();
let exampleCount = 0;
function deref(x) { return x?.$ref ? resolve(x.$ref) : x; }
function validateExample(schema, value, label) {
  schemaSubset(schema);
  const converted = JSON.parse(JSON.stringify(schema).replaceAll("#/components/schemas/", "#/definitions/"));
  const validate = ajv.compile({ ...converted, definitions: rewritten });
  assert(validate(value), label + ": " + JSON.stringify(validate.errors));
  exampleCount++;
}
let operations = "";
for (const [path, methods] of Object.entries(doc.paths)) {
  for (const [method, op] of Object.entries(methods)) {
    assert(["get","post","patch","delete","put"].includes(method));
    assert(op.operationId && !ops.has(op.operationId)); ops.add(op.operationId);
    assert(Object.keys(op.responses).some(x => /^2/.test(x)), path);
    for (const sec of op.security ?? []) for (const name of Object.keys(sec)) assert(doc.components.securitySchemes[name]);
    const params = (op.parameters ?? []).map(deref);
    for (const [, name] of path.matchAll(/\{([^}]+)\}/g)) assert(params.some(p => p.name === name && p.in === "path" && p.required));
    const req = deref(op.requestBody)?.content?.["application/json"];
    const resultTypes = [];
    const response = Object.entries(op.responses).map(([status, item]) => [status, deref(item)]);
    for (const [status, res] of response) {
      const media = res.content?.["application/json"];
      if (status.startsWith("2")) resultTypes.push(status + ": " + (media ? type(media.schema) : "undefined"));
      if (media) checkMedia(media, method + " " + path + " " + status);
    }
    if (req) checkMedia(req, method + " " + path + " request");
    operations += "  " + op.operationId + ": { method: " + JSON.stringify(method.toUpperCase()) + "; path: " + JSON.stringify(path) + "; request: " + (req ? type(req.schema) : "undefined") + "; success: { " + resultTypes.join("; ") + " } };\n";
  }
}
function checkMedia(media, label) {
  schemaSubset(media.schema);
  if ("example" in media) validateExample(media.schema, media.example, label);
  for (const [key, e] of Object.entries(media.examples ?? {})) validateExample(media.schema, deref(e).value, label + "/" + key);
}
assert.equal(ops.size, 24);
assert(exampleCount > 0);
const generated = "// Generated by scripts/openapi.mjs. Do not manually edit.\n// Types describe wire shape; validation and semantic checks are separate.\n" +
  Object.entries(schemas).map(([name, schema]) => "export type " + name + " = " + type(schema) + ";").join("\n") +
  "\n\nexport interface ApiOperations {\n" + operations + "}\n";
const file = fileURLToPath(new URL("src/shared/contracts/generated.ts", root));
if (process.argv.includes("--write")) writeFileSync(file, generated);
else assert.equal(readFileSync(file, "utf8"), generated, "Stale DTOs: run pnpm api:generate");
console.log("OpenAPI subset check: " + ops.size + " operations, " + Object.keys(validators).length + " schemas, " + exampleCount + " embedded examples passed; DTO generation " + (process.argv.includes("--write") ? "written" : "verified"));
