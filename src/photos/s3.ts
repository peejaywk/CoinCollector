// The real photo store: an S3 bucket (ADR 0008). Private and versioned in AWS; any S3-compatible
// server in dev and tests.
//
// Credentials come from the AWS SDK's default chain (AWS_ACCESS_KEY_ID and AWS_SECRET_ACCESS_KEY
// in the cluster, from a Secret), never the repo. Reads are only ever through presigned URLs.
import { DeleteObjectsCommand, PutObjectCommand, S3Client, GetObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { PhotoStoreUnavailable, type PhotoStore } from "./store";

export type S3PhotoStoreOptions = {
  bucket: string;
  region: string;
  /** An S3-compatible server instead of AWS, e.g. "http://s3:7070". Uses path-style URLs. */
  endpoint?: string;
  /**
   * Where browsers reach that server, if not at `endpoint`, e.g. "http://localhost:7070" in the
   * dev container. Signed URLs are made for this address.
   */
  publicEndpoint?: string;
  /** Default: the AWS SDK's credential chain. */
  credentials?: { accessKeyId: string; secretAccessKey: string };
};

/** S3 allows at most this many keys in one DeleteObjects call. */
const DELETE_BATCH = 1000;

export function s3PhotoStore(options: S3PhotoStoreOptions): PhotoStore {
  const client = (endpoint: string | undefined) =>
    new S3Client({
      region: options.region,
      endpoint,
      forcePathStyle: endpoint !== undefined,
      credentials: options.credentials,
      // Only send and check checksums S3 requires, so S3-compatible servers needn't support the newer ones.
      requestChecksumCalculation: "WHEN_REQUIRED",
      responseChecksumValidation: "WHEN_REQUIRED",
    });
  const s3 = client(options.endpoint);
  const signer = options.publicEndpoint ? client(options.publicEndpoint) : s3;
  const { bucket } = options;

  return {
    async put(key, body, contentType) {
      await call(() => s3.send(new PutObjectCommand({ Bucket: bucket, Key: key, Body: body, ContentType: contentType })));
    },

    async delete(keys) {
      for (let i = 0; i < keys.length; i += DELETE_BATCH) {
        const batch = keys.slice(i, i + DELETE_BATCH);
        const result = await call(() =>
          s3.send(
            new DeleteObjectsCommand({
              Bucket: bucket,
              Delete: { Objects: batch.map((Key) => ({ Key })), Quiet: true },
            }),
          ),
        );
        if (result.Errors?.length) {
          const [first] = result.Errors;
          throw new PhotoStoreUnavailable({ cause: new Error(`${first.Code}: ${first.Message} (${first.Key})`) });
        }
      }
    },

    async signedUrl(key, expiresInSeconds) {
      return call(() =>
        getSignedUrl(signer, new GetObjectCommand({ Bucket: bucket, Key: key }), { expiresIn: expiresInSeconds }),
      );
    },
  };
}

async function call<T>(action: () => Promise<T>): Promise<T> {
  try {
    return await action();
  } catch (error) {
    throw new PhotoStoreUnavailable({ cause: error });
  }
}
