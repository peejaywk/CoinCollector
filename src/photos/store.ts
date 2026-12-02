// The photo store: the narrow slice of object storage that Item photos need. Put an object, delete
// objects, and sign a short-lived URL to read one. Everything behind it (S3, the bucket, the
// credentials, the endpoint) belongs to the adapter in ./s3.ts; tests also use an in-memory fake.
//
// Photos never touch the node's disk: uploads are held in memory and go straight to the store.

export interface PhotoStore {
  /** Stores an object, replacing any with the same key. */
  put(key: string, body: Uint8Array, contentType: string): Promise<void>;
  /** Deletes objects. Keys that don't exist are fine: deleting is idempotent. */
  delete(keys: string[]): Promise<void>;
  /** A URL that reads the object for `expiresInSeconds`, without any other credentials. */
  signedUrl(key: string, expiresInSeconds: number): Promise<string>;
}

// Errors. Each message is written for the collector, since the API passes it on as it is.

export class PhotoStoreError extends Error {}

/** The photo bucket isn't configured. */
export class PhotoStoreNotConfigured extends PhotoStoreError {
  constructor() {
    super("Photo storage isn't set up: the PHOTOS_BUCKET setting is missing.");
  }
}

/** The store is down, refused us, or answered with something unexpected. */
export class PhotoStoreUnavailable extends PhotoStoreError {
  constructor(options?: { cause?: unknown }) {
    super("Photo storage isn't responding properly right now, so try again later.", options);
  }
}
