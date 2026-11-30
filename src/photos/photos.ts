// Which photo store the app uses. By default, the S3 bucket named by PHOTOS_BUCKET. Photos are
// optional configuration: without the bucket the rest of the app works, and photo actions
// explain what's missing.
import { s3PhotoStore } from "./s3";
import { PhotoStoreNotConfigured, type PhotoStore } from "./store";

let current: PhotoStore | undefined;

export function getPhotoStore(): PhotoStore {
  if (!current) {
    const bucket = setting("PHOTOS_BUCKET");
    if (!bucket) return notConfigured;
    current = s3PhotoStore({
      bucket,
      region: setting("AWS_REGION") ?? "eu-west-2",
      endpoint: setting("PHOTOS_S3_ENDPOINT"),
      publicEndpoint: setting("PHOTOS_S3_PUBLIC_ENDPOINT"),
    });
  }
  return current;
}

/** Swaps the store, e.g. for an in-memory fake in tests. `undefined` goes back to the default. */
export function setPhotoStore(store: PhotoStore | undefined) {
  current = store;
}

function setting(name: string): string | undefined {
  return process.env[name]?.trim() || undefined;
}

function missingBucket(): never {
  throw new PhotoStoreNotConfigured();
}

const notConfigured: PhotoStore = {
  put: async () => missingBucket(),
  delete: async () => missingBucket(),
  signedUrl: async () => missingBucket(),
};
