import * as cdk from "aws-cdk-lib";
import * as cognito from "aws-cdk-lib/aws-cognito";
import * as iam from "aws-cdk-lib/aws-iam";
import type { Construct } from "constructs";

export interface GoogleSignIn {
  /** Google OAuth web client id (not secret). */
  clientId: string;
  /** Name of the Secrets Manager secret (plain string) holding the Google client secret. */
  secretName: string;
  /** Prefix of the Cognito domain, e.g. "intervr-ai-auth" -> intervr-ai-auth.auth.<region>.amazoncognito.com */
  domainPrefix: string;
  /** Exact URLs Cognito may redirect back to after Google sign-in. */
  callbackUrls: string[];
}

export interface AuthStackProps extends cdk.StackProps {
  /** Optional "Continue with Google". Without it the pool is email + password only, with no OAuth surface at all. */
  google?: GoogleSignIn;
}

/**
 * Sign-in for the web app: an Amazon Cognito user pool with email + password.
 * The app talks to it from the server only (src/modules/auth), through a
 * confidential app client: the browser never gets Cognito credentials.
 */
export class AuthStack extends cdk.Stack {
  public readonly userPool: cognito.UserPool;
  public readonly appClient: cognito.UserPoolClient;

  constructor(scope: Construct, id: string, props?: AuthStackProps) {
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

    const google = props?.google;
    let googleProvider: cognito.UserPoolIdentityProviderGoogle | undefined;
    if (google) {
      // Only the sign-in handshake with Google goes through Cognito's domain; the app still issues its own cookies.
      this.userPool.addDomain("Domain", { cognitoDomain: { domainPrefix: google.domainPrefix } });
      googleProvider = new cognito.UserPoolIdentityProviderGoogle(this, "Google", {
        userPool: this.userPool,
        clientId: google.clientId,
        clientSecretValue: cdk.SecretValue.secretsManager(google.secretName), // resolved at deploy; never in the template
        scopes: ["openid", "email", "profile"],
        attributeMapping: {
          email: cognito.ProviderAttribute.GOOGLE_EMAIL,
          fullname: cognito.ProviderAttribute.GOOGLE_NAME,
        },
      });
    }

    this.appClient = this.userPool.addClient("Web", {
      userPoolClientName: "intervr-web-server",
      generateSecret: true, // used only by our server (SECRET_HASH), never shipped to the browser
      authFlows: { userPassword: true }, // refresh-token auth is always on; no SRP, no custom flows
      ...(google
        ? {
            // Authorization-code flow only (with PKCE and our client secret); no implicit tokens in URLs.
            oAuth: {
              flows: { authorizationCodeGrant: true },
              scopes: [cognito.OAuthScope.OPENID, cognito.OAuthScope.EMAIL, cognito.OAuthScope.PROFILE],
              callbackUrls: google.callbackUrls,
              logoutUrls: [],
            },
            supportedIdentityProviders: [
              cognito.UserPoolClientIdentityProvider.COGNITO,
              cognito.UserPoolClientIdentityProvider.GOOGLE,
            ],
          }
        : { disableOAuth: true }), // email + password only: our own pages call our own API, no redirects
      preventUserExistenceErrors: true,
      enableTokenRevocation: true,
      accessTokenValidity: cdk.Duration.days(1),
      idTokenValidity: cdk.Duration.days(1),
      refreshTokenValidity: cdk.Duration.days(30),
    });

    if (googleProvider) this.appClient.node.addDependency(googleProvider);

    // What the server needs beyond the public sign-in calls: delete an account (DELETE /me) and read it for the export.
    // Attach this managed policy to the app's role (Amplify compute role) or to the local dev user.
    const adminPolicy = new iam.ManagedPolicy(this, "AppCognitoAccess", {
      managedPolicyName: "intervr-app-cognito-access",
      statements: [
        new iam.PolicyStatement({
          actions: [
            "cognito-idp:AdminDeleteUser",
            "cognito-idp:AdminGetUser",
            "cognito-idp:AdminUserGlobalSignOut",
            "cognito-idp:ListUsers", // find a Google-linked account by its `sub` (its username is not the sub)
          ],
          resources: [this.userPool.userPoolArn],
        }),
      ],
    });

    new cdk.CfnOutput(this, "UserPoolId", { value: this.userPool.userPoolId });
    new cdk.CfnOutput(this, "UserPoolClientId", { value: this.appClient.userPoolClientId });
    new cdk.CfnOutput(this, "AppCognitoAccessPolicyArn", { value: adminPolicy.managedPolicyArn });
    if (google) {
      new cdk.CfnOutput(this, "CognitoDomain", { value: `${google.domainPrefix}.auth.${this.region}.amazoncognito.com` });
    }
    // The client secret is deliberately NOT an output. Read it once with:
    //   aws cognito-idp describe-user-pool-client --user-pool-id <UserPoolId> --client-id <UserPoolClientId> \
    //     --query UserPoolClient.ClientSecret --output text --region ap-south-1
  }
}
