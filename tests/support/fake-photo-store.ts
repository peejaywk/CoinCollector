// An in-memory stand-in for the photo store. Its signed URLs are made up, and never fetched.
import type { PhotoStore } from "@/photos/store";

export const FAKE_PHOTO_HOST = "https://photos.fake.test";

export class FakePhotoStore implements PhotoStore {
  /** What's in the "bucket", by key. */
  readonly objects = new Map<string, { body: Uint8Array; contentType: string }>();
  private failure: Error | null = null;

  /** Every call fails with this error until `recover()`. */
  failWith(error: Error) {
    this.failure = error;
  }

  recover() {
    this.failure = null;
  }

  async put(key: string, body: Uint8Array, contentType: string) {
    this.check();
    this.objects.set(key, { body: body.slice(), contentType });
  }

  async delete(keys: string[]) {
    this.check();
    for (const key of keys) this.objects.delete(key);
  }

  async signedUrl(key: string, expiresInSeconds: number) {
    this.check();
    return `${FAKE_PHOTO_HOST}/${key}?expires-in=${expiresInSeconds}`;
  }

  private check() {
    if (this.failure) throw this.failure;
  }
}
