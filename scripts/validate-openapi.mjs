import fs from 'node:fs';
import path from 'node:path';

/**
 * Validates structural and contract invariants on openapi/openapi.yaml before TypeScript
 * SDK generation runs (inspired by OpenAPI metamodel well-formedness constraints):
 * - No wildcard media types
 * - Unique operationIds with no Spring collision suffixes (_1, _2, ...)
 * - No ungenerated free-form JsonNode schema references
 * - All `#/components/schemas/<Name>` pointers resolve to declared schemas
 * - bearerAuth security scheme & explicit 204 responses on optional GET endpoints
 */
const specPath = path.resolve(process.cwd(), 'openapi/openapi.yaml');
const raw = fs.readFileSync(specPath, 'utf8');
const lines = raw.split(/\r?\n/);

const errors = [];

if (!/^openapi:\s*3\.0\./m.test(raw)) {
  errors.push('Missing `openapi: 3.0.x` header.');
}

if (!/bearerAuth:/m.test(raw)) {
  errors.push('Missing `bearerAuth` security scheme.');
}

if (/['"]?\*\/\*['"]?:/m.test(raw)) {
  errors.push('Wildcard `*/*` content media type found; use explicit media types (e.g., application/json).');
}

if (raw.includes('#/components/schemas/JsonNode')) {
  errors.push('Free-form `$ref: "#/components/schemas/JsonNode"` found; declare a typed @Schema.');
}

const operationIds = new Map();
const operationIdRegex = /^\s+operationId:\s*([A-Za-z0-9_]+)\s*$/;
for (let i = 0; i < lines.length; i += 1) {
  const match = lines[i].match(operationIdRegex);
  if (!match) continue;
  const opId = match[1];
  if (/_\d+$/.test(opId)) {
    errors.push(`Line ${i + 1}: operationId '${opId}' has a collision suffix; split controller mappings cleanly.`);
  }
  if (operationIds.has(opId)) {
    errors.push(`Line ${i + 1}: duplicate operationId '${opId}' (first seen on line ${operationIds.get(opId)}).`);
  } else {
    operationIds.set(opId, i + 1);
  }
}

// Parse top-level component schema names (4-space indent under `  schemas:`)
const declaredSchemas = new Set();
let inComponents = false;
let inSchemas = false;
for (const line of lines) {
  if (/^components:\s*$/.test(line)) {
    inComponents = true;
    inSchemas = false;
    continue;
  }
  if (/^[a-zA-Z0-9_-]+:/.test(line) && !/^components:/.test(line)) {
    inComponents = false;
    inSchemas = false;
    continue;
  }
  if (inComponents && /^  schemas:\s*$/.test(line)) {
    inSchemas = true;
    continue;
  }
  if (inComponents && /^  [a-zA-Z0-9_-]+:\s*$/.test(line) && !/^  schemas:/.test(line)) {
    inSchemas = false;
    continue;
  }
  if (inSchemas) {
    const schemaMatch = line.match(/^    ([A-Za-z0-9_]+):\s*$/);
    if (schemaMatch) {
      declaredSchemas.add(schemaMatch[1]);
    }
  }
}

for (const requiredSchema of [
  'UserTagsSnapshotDto',
  'ProblemTagRequest',
  'GameIntuitionDto',
  'SpatialVisualFrame',
  'TitleUpdateRequest',
  'TeachingVoiceCatalogDto',
  'TeachingVoiceOptionDto',
]) {
  if (!declaredSchemas.has(requiredSchema)) {
    errors.push(`Missing expected typed schema '${requiredSchema}' under components.schemas.`);
  }
}

// Validate every $ref pointer to #/components/schemas/<Name>
const refRegex = /#\/components\/schemas\/([A-Za-z0-9_]+)/g;
let refMatch;
while ((refMatch = refRegex.exec(raw)) !== null) {
  const target = refMatch[1];
  if (!declaredSchemas.has(target)) {
    errors.push(`Dangling $ref '#/${target}' — schema is not declared in components.schemas.`);
  }
}

if (!/"204":/m.test(raw)) {
  errors.push('Expected at least one explicit `"204"` response declaration for optional GET endpoints.');
}

if (errors.length > 0) {
  console.error('OpenAPI contract validation FAILED:\n- ' + errors.join('\n- '));
  process.exit(1);
}

console.log(
  `OpenAPI contract validation PASSED (${operationIds.size} operations, ${declaredSchemas.size} schemas).`
);
