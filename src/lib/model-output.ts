/** The AI provider answered, but not with something we can use (a 502, not the client's fault). */
export class ModelOutputError extends Error {
  constructor(message = "The AI service returned an unusable response.") {
    super(message);
    this.name = "ModelOutputError";
  }
}
