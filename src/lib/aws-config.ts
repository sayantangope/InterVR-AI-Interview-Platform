/**
 * Settings shared by every AWS SDK client the web app creates (S3, SES, SQS).
 *
 * On AWS the app's IAM role supplies credentials and none are set here. Hosts that
 * reserve the AWS_* variable names (Vercel) cannot use the default credential chain,
 * so APP_AWS_ACCESS_KEY_ID / APP_AWS_SECRET_ACCESS_KEY carry an access key instead.
 * APP_AWS_REGION does the same for the region (such hosts set AWS_REGION to their own).
 */
export interface AwsClientEnv {
  AWS_REGION: string;
  APP_AWS_REGION?: string;
  APP_AWS_ACCESS_KEY_ID?: string;
  APP_AWS_SECRET_ACCESS_KEY?: string;
}

export interface AwsClientConfig {
  region: string;
  credentials?: { accessKeyId: string; secretAccessKey: string };
}

export function awsClientConfig(env: AwsClientEnv): AwsClientConfig {
  const region = env.APP_AWS_REGION ?? env.AWS_REGION;
  if (env.APP_AWS_ACCESS_KEY_ID && env.APP_AWS_SECRET_ACCESS_KEY) {
    return {
      region,
      credentials: { accessKeyId: env.APP_AWS_ACCESS_KEY_ID, secretAccessKey: env.APP_AWS_SECRET_ACCESS_KEY },
    };
  }
  return { region }; // default credential chain: role, or a named profile locally
}
