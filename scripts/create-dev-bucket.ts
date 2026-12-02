// Creates the dev photo bucket (PHOTOS_BUCKET) on the local S3-compatible server
// (PHOTOS_S3_ENDPOINT) if it isn't there yet. Dev container only: in the cluster the bucket comes
// from Terraform in home-cluster, and the app never creates buckets.
import { CreateBucketCommand, HeadBucketCommand, S3Client } from "@aws-sdk/client-s3";

const bucket = process.env.PHOTOS_BUCKET;
const endpoint = process.env.PHOTOS_S3_ENDPOINT;
if (!bucket || !endpoint) {
  console.log("PHOTOS_BUCKET or PHOTOS_S3_ENDPOINT isn't set, so there's no local photo bucket to create.");
  process.exit(0);
}

const s3 = new S3Client({ region: process.env.AWS_REGION ?? "eu-west-2", endpoint, forcePathStyle: true });
try {
  await s3.send(new HeadBucketCommand({ Bucket: bucket }));
  console.log(`Photo bucket ${bucket} is already there.`);
} catch {
  await s3.send(new CreateBucketCommand({ Bucket: bucket }));
  console.log(`Created photo bucket ${bucket} at ${endpoint}.`);
}
