/** Validates only the JSON Schema subset used in this package; not a general validator. */
export function validateAgainstSchema(value, schema, path = "$", errors = []) {
  const add = (code, message) => errors.push({ path, code, message });
  if (schema.anyOf) {
    if (!schema.anyOf.some(option => validateAgainstSchema(value, option, path, []).length === 0)) {
      add("type", "Value does not match an allowed shape.");
    }
    return errors;
  }
  if (schema.const !== undefined && value !== schema.const) add("const", `Expected ${JSON.stringify(schema.const)}.`);
  if (schema.enum && !schema.enum.includes(value)) add("enum", "Value is not in the allowed set.");
  const types = Array.isArray(schema.type) ? schema.type : schema.type ? [schema.type] : [];
  const isType = type => type === "null" ? value === null
    : type === "array" ? Array.isArray(value)
    : type === "object" ? value !== null && typeof value === "object" && !Array.isArray(value)
    : type === "number" ? typeof value === "number" && Number.isFinite(value)
    : type === "integer" ? Number.isSafeInteger(value)
    : typeof value === type;
  if (types.length && !types.some(isType)) {
    add("type", `Expected ${types.join(" or ")}.`);
    return errors;
  }
  if (value === null) return errors;
  if (typeof value === "string") {
    if (schema.minLength !== undefined && value.trim().length < schema.minLength) add("min_length", "Text must not be empty.");
    if (schema.maxLength !== undefined && value.length > schema.maxLength) add("max_length", "Text exceeds the allowed length.");
    if (schema.pattern && !new RegExp(schema.pattern).test(value)) add("pattern", "Text does not match the required format.");
    if (schema.format === "date") {
      const parsed = new Date(`${value}T00:00:00.000Z`);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || !Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== value) {
        add("date", "Expected a valid calendar date in YYYY-MM-DD format.");
      }
    }
  }
  if (typeof value === "number") {
    if (schema.minimum !== undefined && value < schema.minimum) add("minimum", `Must be at least ${schema.minimum}.`);
    if (schema.maximum !== undefined && value > schema.maximum) add("maximum", `Must be at most ${schema.maximum}.`);
  }
  if (Array.isArray(value)) {
    if (schema.minItems !== undefined && value.length < schema.minItems) add("min_items", `Requires at least ${schema.minItems} item(s).`);
    if (schema.maxItems !== undefined && value.length > schema.maxItems) add("max_items", "Too many items.");
    if (schema.uniqueItems && new Set(value.map(item => JSON.stringify(item))).size !== value.length) add("duplicate", "Items must be unique.");
    if (schema.items) value.forEach((item, index) => validateAgainstSchema(item, schema.items, `${path}[${index}]`, errors));
  } else if (typeof value === "object") {
    for (const key of schema.required ?? []) {
      if (!Object.hasOwn(value, key)) errors.push({ path: `${path}.${key}`, code: "required", message: "Required field is missing." });
    }
    for (const [key, item] of Object.entries(value)) {
      if (schema.properties && Object.hasOwn(schema.properties, key)) validateAgainstSchema(item, schema.properties[key], `${path}.${key}`, errors);
      else if (schema.additionalProperties === false) errors.push({ path: `${path}.${key}`, code: "additional_property", message: "Field is outside the agreed contract." });
    }
  }
  return errors;
}
