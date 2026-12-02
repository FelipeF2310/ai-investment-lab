import Ajv2020 from "ajv/dist/2020.js";
import addFormats from "ajv-formats";
import packetSchema from "../../../contracts/evidence_packet.schema.json" with { type: "json" };
import reviewSchema from "../../../contracts/review.schema.json" with { type: "json" };

// Only fixed application schemas are compiled. Never compile a document-supplied schema.
const ajv = new Ajv2020({
  strict: true,
  allErrors: true,
  coerceTypes: false,
  useDefaults: false,
  removeAdditional: false,
});
addFormats(ajv, ["date"]);
const packetValidator = ajv.compile(packetSchema);
const reviewValidator = ajv.compile(reviewSchema);
export function validateSchemaBoundary(packet: unknown, review: unknown) {
  const packetValid = packetValidator(packet);
  const packetErrors = (packetValidator.errors ?? []).map((error) => ({
    path: error.instancePath,
    code: error.keyword,
    message: error.message,
  }));
  const reviewValid = reviewValidator(review);
  const reviewErrors = (reviewValidator.errors ?? []).map((error) => ({
    path: error.instancePath,
    code: error.keyword,
    message: error.message,
  }));
  return { valid: packetValid && reviewValid, packetErrors, reviewErrors };
}

export function validatePacketSchema(packet: unknown) {
  const valid = packetValidator(packet);
  return {
    valid: !!valid,
    errors: (packetValidator.errors ?? []).map((error) => ({
      path: error.instancePath,
      code: error.keyword,
      message: error.message ?? "Invalid packet.",
    })),
  };
}
