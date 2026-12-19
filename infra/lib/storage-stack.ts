import * as cdk from "aws-cdk-lib";
import * as iam from "aws-cdk-lib/aws-iam";
import * as s3 from "aws-cdk-lib/aws-s3";
import type { Construct } from "constructs";

export interface StorageStackProps extends cdk.StackProps {
  /** Browser origins allowed to PUT/GET through presigned URLs. */
  allowedOrigins: string[];
}

export class StorageStack extends cdk.Stack {
  public readonly bucket: s3.Bucket;

  constructor(scope: Construct, id: string, props: StorageStackProps) {
    super(scope, id, props);

    this.bucket = new s3.Bucket(this, "Files", {
      blockPublicAccess: s3.BlockPublicAccess.BLOCK_ALL,
      enforceSSL: true,
      encryption: s3.BucketEncryption.KMS_MANAGED, // aws/s3 key: SSE-KMS without a paid CMK
      bucketKeyEnabled: true,
      versioned: true,
      objectOwnership: s3.ObjectOwnership.BUCKET_OWNER_ENFORCED,
      removalPolicy: cdk.RemovalPolicy.RETAIN, // never delete user data with the stack
      lifecycleRules: [
        { id: "expire-recordings-30d", prefix: "recordings/", expiration: cdk.Duration.days(30) },
        { id: "expire-old-versions-30d", noncurrentVersionExpiration: cdk.Duration.days(30) },
        { id: "abort-incomplete-multipart-7d", abortIncompleteMultipartUploadAfter: cdk.Duration.days(7) },
      ],
      cors: [
        {
          allowedMethods: [s3.HttpMethods.PUT, s3.HttpMethods.GET, s3.HttpMethods.HEAD],
          allowedOrigins: props.allowedOrigins,
          allowedHeaders: ["content-type"],
          exposedHeaders: ["ETag"],
          maxAge: 3000,
        },
      ],
    });

    // Local development only. In AWS the app uses an IAM role instead.
    // No access key is created here (it would be stored in the CloudFormation
    // template); create one by hand with `aws iam create-access-key`.
    const devUser = new iam.User(this, "LocalDevUser", { userName: "intervr-local-dev" });
    devUser.addToPolicy(
      new iam.PolicyStatement({
        sid: "ObjectAccess",
        actions: ["s3:GetObject", "s3:PutObject", "s3:DeleteObject", "s3:DeleteObjectVersion"],
        resources: [this.bucket.arnForObjects("resumes/*"), this.bucket.arnForObjects("recordings/*")],
      }),
    );
    devUser.addToPolicy(
      new iam.PolicyStatement({
        sid: "ListOwnPrefixes",
        actions: ["s3:ListBucket"],
        resources: [this.bucket.bucketArn],
        conditions: { StringLike: { "s3:prefix": ["resumes/*", "recordings/*"] } },
      }),
    );
    // The bucket is KMS-encrypted with the AWS-managed key, which only
    // allows use through S3 for principals in this account.
    devUser.addToPolicy(
      new iam.PolicyStatement({
        sid: "UseS3ManagedKey",
        actions: ["kms:GenerateDataKey", "kms:Decrypt"],
        resources: ["*"],
        conditions: {
          StringEquals: { "kms:ViaService": `s3.${this.region}.amazonaws.com` },
        },
      }),
    );

    new cdk.CfnOutput(this, "BucketName", { value: this.bucket.bucketName });
    new cdk.CfnOutput(this, "DevUserName", { value: devUser.userName });
  }
}
