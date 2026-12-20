import assert from "node:assert/strict";
import test from "node:test";
import * as cdk from "aws-cdk-lib";
import { Match, Template } from "aws-cdk-lib/assertions";
import { AuthStack } from "../lib/auth-stack";

function synth() {
  const app = new cdk.App();
  return Template.fromStack(new AuthStack(app, "T", { env: { account: "123456789012", region: "ap-south-1" } }));
}

test("pool signs in with email, verifies it, and never deletes accounts with the stack", () => {
  const t = synth();
  t.hasResourceProperties("AWS::Cognito::UserPool", {
    UsernameAttributes: ["email"],
    AutoVerifiedAttributes: ["email"],
    MfaConfiguration: "OFF",
    DeletionProtection: "ACTIVE",
    AccountRecoverySetting: { RecoveryMechanisms: [{ Name: "verified_email", Priority: 1 }] },
    Policies: { PasswordPolicy: Match.objectLike({ MinimumLength: 8, RequireLowercase: true, RequireUppercase: true, RequireNumbers: true }) },
  });
  const pool = Object.values(t.findResources("AWS::Cognito::UserPool"))[0];
  assert.equal(pool.DeletionPolicy, "Retain");
});

test("app client is confidential, password flow only, hides whether an email exists, 1 day / 30 day tokens", () => {
  const t = synth();
  t.hasResourceProperties("AWS::Cognito::UserPoolClient", {
    GenerateSecret: true,
    ExplicitAuthFlows: Match.arrayWith(["ALLOW_USER_PASSWORD_AUTH", "ALLOW_REFRESH_TOKEN_AUTH"]),
    PreventUserExistenceErrors: "ENABLED",
    EnableTokenRevocation: true,
    RefreshTokenValidity: 43200, // minutes: 30 days
    AccessTokenValidity: 1440,
    IdTokenValidity: 1440,
  });
  const client = Object.values(t.findResources("AWS::Cognito::UserPoolClient"))[0];
  const flows: string[] = client.Properties.ExplicitAuthFlows;
  assert.ok(!flows.includes("ALLOW_USER_SRP_AUTH") && !flows.includes("ALLOW_CUSTOM_AUTH"));
  assert.notEqual(client.Properties.AllowedOAuthFlowsUserPoolClient, true); // no hosted UI / OAuth redirects
  assert.equal(client.Properties.AllowedOAuthFlows, undefined);
  assert.equal(client.Properties.CallbackURLs, undefined);
});

test("the admin policy is limited to deleting and reading accounts in this pool; the client secret is not an output", () => {
  const t = synth();
  t.hasResourceProperties("AWS::IAM::ManagedPolicy", {
    PolicyDocument: {
      Statement: [
        Match.objectLike({
          Action: ["cognito-idp:AdminDeleteUser", "cognito-idp:AdminGetUser", "cognito-idp:AdminUserGlobalSignOut"],
          Effect: "Allow",
        }),
      ],
    },
  });
  const outputs = Object.keys(t.toJSON().Outputs ?? {});
  assert.deepEqual(outputs.sort(), ["AppCognitoAccessPolicyArn", "UserPoolClientId", "UserPoolId"]);
});
