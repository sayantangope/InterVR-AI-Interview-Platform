/** The AI provider answered, but not with something we can use (a 502, not the client's fault). */
export class ModelOutputError extends Error {
  constructor(message = "The AI service returned an unusable response.") {
    super(message);
    this.name = "ModelOutputError";
  }
}

/** Every configured AI provider is failing right now (breaker open); a 503, retry shortly. */
export class AiUnavailableError extends Error {
  constructor(message = "The AI service is temporarily unavailable.") {
    super(message);
    this.name = "AiUnavailableError";
  }
}

/** The AI provider did not answer within the time limit (a 504). */
export class AiTimeoutError extends Error {
  constructor(message = "The AI service took too long to respond.") {
    super(message);
    this.name = "AiTimeoutError";
  }
}
