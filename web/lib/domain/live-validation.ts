import Ajv2020, { type ValidateFunction } from "ajv/dist/2020.js";
// Visitor builds alias this module to Ajv standalone code, generated from
// the same fixed schema. The normal application compiles only on first use.
let validate: ValidateFunction | undefined;
export function validateResult(value: unknown, schema: object) {
  validate ??= new Ajv2020({ strict: true, allErrors: true }).compile(schema);
  return validate(value);
}

let answer: ValidateFunction | undefined;
export function validateAnswer(value: unknown, schema: object) {
  answer ??= new Ajv2020({ strict: true, allErrors: true }).compile(schema);
  return answer(value);
}

let pilot: ValidateFunction | undefined;
export function validatePilot(value: unknown, schema: object) {
  pilot ??= new Ajv2020({ strict: true, allErrors: true }).compile(schema);
  return pilot(value);
}

let guide: ValidateFunction | undefined;
export function validateGuide(value: unknown, schema: object) {
  guide ??= new Ajv2020({ strict: true, allErrors: true }).compile(schema);
  return guide(value);
}

let recipe: ValidateFunction | undefined;
export function validateRecipe(value: unknown, schema: object) {
  recipe ??= new Ajv2020({ strict: true, allErrors: true }).compile(schema);
  return recipe(value);
}
