import * as cdk from "aws-cdk-lib";
import * as cognito from "aws-cdk-lib/aws-cognito";
import * as iam from "aws-cdk-lib/aws-iam";
import type { Construct } from "constructs";

/**
 * Sign-in for the web app: an Amazon Cognito user pool with email + password.
 * The app talks to it from the server only (src/modules/auth), through a
 * confidential app client: the browser never gets Cognito credentials.
 */
export class AuthStack extends cdk.Stack {
  public readonly userPool: cognito.UserPool;
  public readonly appClient: cognito.UserPoolClient;

  constructor(scope: Construct, id: string, props?: cdk.StackProps) {
    super(scope, id, props);

    this.userPool = new cognito.UserPool(this, "Users", {
      userPoolName: "intervr-users",
      selfSignUpEnabled: true,
      signInAliases: { email: true },
      signInCaseSensitive: false,
      autoVerify: { email: true }, // a code is emailed at sign-up; no one registers with an address they do not own
      standardAttributes: {
        email: { required: true, mutable: true },
        fullname: { required: false, mutable: true },
      },
      passwordPolicy: {
        minLength: 8,
        requireLowercase: true,
        requireUppercase: true,
        requireDigits: true,
        requireSymbols: false,
      },
      mfa: cognito.Mfa.OFF,
      accountRecovery: cognito.AccountRecovery.EMAIL_ONLY,
      email: cognito.UserPoolEmail.withCognito(), // 50 emails/day; switch to SES (README) before real traffic
      deletionProtection: true,
      removalPolicy: cdk.RemovalPolicy.RETAIN, // never delete people's accounts with the stack
    });

    this.appClient = this.userPool.addClient("Web", {
      userPoolClientName: "intervr-web-server",
      generateSecret: true, // used only by our server (SECRET_HASH), never shipped to the browser
      authFlows: { userPassword: true }, // refresh-token auth is always on; no SRP, no custom flows
      disableOAuth: true, // no hosted UI, no redirects: our own pages call our own API
      preventUserExistenceErrors: true,
      enableTokenRevocation: true,
      accessTokenValidity: cdk.Duration.days(1),
      idTokenValidity: cdk.Duration.days(1),
      refreshTokenValidity: cdk.Duration.days(30),
    });

    // What the server needs beyond the public sign-in calls: delete an account (DELETE /me) and read it for the export.
    // Attach this managed policy to the app's role (Amplify compute role) or to the local dev user.
    const adminPolicy = new iam.ManagedPolicy(this, "AppCognitoAccess", {
      managedPolicyName: "intervr-app-cognito-access",
      statements: [
        new iam.PolicyStatement({
          actions: ["cognito-idp:AdminDeleteUser", "cognito-idp:AdminGetUser", "cognito-idp:AdminUserGlobalSignOut"],
          resources: [this.userPool.userPoolArn],
        }),
      ],
    });

    new cdk.CfnOutput(this, "UserPoolId", { value: this.userPool.userPoolId });
    new cdk.CfnOutput(this, "UserPoolClientId", { value: this.appClient.userPoolClientId });
    new cdk.CfnOutput(this, "AppCognitoAccessPolicyArn", { value: adminPolicy.managedPolicyArn });
    // The client secret is deliberately NOT an output. Read it once with:
    //   aws cognito-idp describe-user-pool-client --user-pool-id <UserPoolId> --client-id <UserPoolClientId> \
    //     --query UserPoolClient.ClientSecret --output text --region ap-south-1
  }
}
