import type { ExampleValidationInput } from "../schemas/example";

export function processExampleValidation(input: ExampleValidationInput) {
  return {
    name: input.name,
    email: input.email,
  };
}
