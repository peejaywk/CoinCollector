// A fresh bucket on the S3-compatible server the dev container and CI run (TEST_S3_ENDPOINT, a
// versitygw container: ADR 0008), so photo tests exercise the real S3 adapter without AWS.
import { randomUUID } from "node:crypto";
import {
  CreateBucketCommand,
  DeleteBucketCommand,
  DeleteObjectsCommand,
  ListObjectsV2Command,
  S3Client,
} from "@aws-sdk/client-s3";
import { s3PhotoStore } from "@/photos/s3";
import type { PhotoStore } from "@/photos/store";

const REGION = "eu-west-2";

function settings() {
  const endpoint = process.env.TEST_S3_ENDPOINT;
  const accessKeyId = process.env.TEST_S3_ACCESS_KEY_ID;
  const secretAccessKey = process.env.TEST_S3_SECRET_ACCESS_KEY;
  if (!endpoint || !accessKeyId || !secretAccessKey) {
    throw new Error(
      "TEST_S3_ENDPOINT, TEST_S3_ACCESS_KEY_ID and TEST_S3_SECRET_ACCESS_KEY must point at the S3-compatible test server",
    );
  }
  return { endpoint, credentials: { accessKeyId, secretAccessKey } };
}

export type TestBucket = {
  name: string;
  store: PhotoStore;
  /** Every key in the bucket. */
  keys(): Promise<string[]>;
  /** Empties and deletes the bucket. */
  remove(): Promise<void>;
};

export async function createTestBucket(): Promise<TestBucket> {
  const { endpoint, credentials } = settings();
  const client = new S3Client({ region: REGION, endpoint, forcePathStyle: true, credentials });
  const name = `test-${randomUUID()}`;
  await client.send(new CreateBucketCommand({ Bucket: name }));

  const keys = async () => {
    const listed = await client.send(new ListObjectsV2Command({ Bucket: name }));
    return (listed.Contents ?? []).map((object) => object.Key!).sort();
  };

  return {
    name,
    store: s3PhotoStore({ bucket: name, region: REGION, endpoint, credentials }),
    keys,
    async remove() {
      const remaining = await keys();
      if (remaining.length > 0) {
        await client.send(
          new DeleteObjectsCommand({ Bucket: name, Delete: { Objects: remaining.map((Key) => ({ Key })) } }),
        );
      }
      await client.send(new DeleteBucketCommand({ Bucket: name }));
      client.destroy();
    },
  };
}
