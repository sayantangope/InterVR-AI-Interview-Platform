import * as steps from "@/jobs/steps";
import { ensureSecrets } from "./shared/bootstrap";

/**
 * One Lambda per Step Functions task, all built from this file (the CDK stack
 * points each function at a different export). Each loads the secrets on a
 * cold start, then runs the matching src/jobs/steps handler.
 */
const lambdaStep =
  (handler: (input: steps.StepState) => Promise<steps.StepState>) =>
  async (event: steps.StepState): Promise<steps.StepState> => {
    await ensureSecrets();
    return steps.inStepContext(event, () => handler(event));
  };

export const aggregateScores = lambdaStep(steps.aggregateScores);
export const computeTrustScore = lambdaStep(steps.computeTrustScore);
export const generateReport = lambdaStep(steps.generateReport);
export const saveReport = lambdaStep(steps.saveReport);
export const sendReportEmail = lambdaStep(steps.sendReportEmail);
export const markReportFailed = lambdaStep(steps.markReportFailed);
