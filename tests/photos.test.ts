// Item photos, through the API. Every behaviour runs twice: against the in-memory fake store, and
// against a fresh bucket on the S3-compatible server (versitygw) the dev container and CI run, so
// the real S3 adapter is exercised end to end, signed URLs included.
import { randomBytes } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { MAX_PHOTO_BYTES, PHOTO_URL_TTL_SECONDS } from "@/collection/photos";
import { setPhotoStore } from "@/photos/photos";
import { PhotoStoreUnavailable, type PhotoStore } from "@/photos/store";
import { api } from "./support/api";
import { FakePhotoStore } from "./support/fake-photo-store";
import { createTestBucket, type TestBucket } from "./support/s3";

const MISSING_ID = "6f1d3c1e-8a52-4c38-9c36-0d4f7c1b2a90";

// Made-up images: the right first bytes for their type, then noise.
const image = {
  jpeg: (size = 2048) => bytes([0xff, 0xd8, 0xff, 0xe0], size),
  png: (size = 2048) => bytes([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], size),
  webp: (size = 2048) => bytes([...ascii("RIFF"), 0, 0, 0, 0, ...ascii("WEBP")], size),
  gif: (size = 2048) => bytes(ascii("GIF89a"), size),
};

function ascii(text: string) {
  return [...text].map((char) => char.charCodeAt(0));
}

function bytes(start: number[], size: number): Uint8Array<ArrayBuffer> {
  const body = new Uint8Array(randomBytes(size));
  body.set(start);
  return body;
}

function photoForm(body: Uint8Array<ArrayBuffer>, name = "coin.jpg", type = "image/jpeg") {
  const form = new FormData();
  form.set("photo", new File([body], name, { type }));
  return form;
}

async function anItem() {
  const type = await api.post("/api/types", { issuer: "Republic of Testland", title: "1 Florin" });
  const issue = await api.post(`/api/types/${type.body.type.id}/issues`, { year: 1967 });
  const item = await api.post(`/api/issues/${issue.body.issue.id}/items`, { grade: "VF" });
  expect(item.status).toBe(201);
  return item.body.item as { id: string };
}

async function upload(itemId: string, body: Uint8Array<ArrayBuffer>, name?: string, type?: string) {
  return api.form(`/api/items/${itemId}/photos`, photoForm(body, name, type));
}

async function photosOf(itemId: string) {
  const response = await api.get(`/api/items/${itemId}/photos`);
  expect(response.status).toBe(200);
  return response.body.photos as Array<{ id: string; url: string; contentType: string; sizeBytes: number }>;
}

/** A store under test: what's in it, and how a signed URL reads back (null if it can't be fetched). */
type Backend = {
  store: PhotoStore;
  keys(): Promise<string[]>;
  fetchSigned(url: string): Promise<{ status: number; body?: Uint8Array; contentType?: string | null } | null>;
  cleanUp(): Promise<void>;
};

const backends: Array<[string, () => Promise<Backend>]> = [
  [
    "in-memory fake",
    async () => {
      const fake = new FakePhotoStore();
      return {
        store: fake,
        keys: async () => [...fake.objects.keys()].sort(),
        fetchSigned: async () => null,
        cleanUp: async () => {},
      };
    },
  ],
  [
    "S3-compatible server",
    async () => {
      const bucket: TestBucket = await createTestBucket();
      return {
        store: bucket.store,
        keys: bucket.keys,
        fetchSigned: async (url) => {
          const response = await fetch(url);
          return {
            status: response.status,
            body: new Uint8Array(await response.arrayBuffer()),
            contentType: response.headers.get("content-type"),
          };
        },
        cleanUp: bucket.remove,
      };
    },
  ],
];

describe.each(backends)("Item photos (%s)", (_name, makeBackend) => {
  let backend: Backend;

  beforeEach(async () => {
    backend = await makeBackend();
    setPhotoStore(backend.store);
  });

  afterEach(async () => {
    setPhotoStore(undefined);
    await backend.cleanUp();
  });

  describe("uploading", () => {
    it("stores a photo in the bucket and lists it with a signed URL", async () => {
      const item = await anItem();
      const jpeg = image.jpeg();

      const response = await upload(item.id, jpeg);

      expect(response.status).toBe(201);
      const photo = response.body.photo;
      expect(photo).toEqual({
        id: expect.any(String),
        contentType: "image/jpeg",
        sizeBytes: jpeg.byteLength,
        createdAt: expect.any(String),
        url: expect.any(String),
        urlExpiresAt: expect.any(String),
      });
      expect(await backend.keys()).toEqual([`items/${item.id}/photos/${photo.id}`]);
      expect((await photosOf(item.id)).map((p) => p.id)).toEqual([photo.id]);

      const read = await backend.fetchSigned((await photosOf(item.id))[0].url);
      if (read) {
        expect(read.status).toBe(200);
        expect(read.contentType).toBe("image/jpeg");
        expect(read.body).toEqual(jpeg);
      }
    });

    it("accepts JPEG, PNG and WebP, recognised by their content, and keeps several per Item", async () => {
      const item = await anItem();

      // A phone's camera upload is often named "image.jpg" whatever it is; the content decides.
      const types = [];
      for (const body of [image.jpeg(), image.png(), image.webp()]) {
        const response = await upload(item.id, body, "image.jpg", "application/octet-stream");
        expect(response.status).toBe(201);
        types.push(response.body.photo.contentType);
      }

      expect(types).toEqual(["image/jpeg", "image/png", "image/webp"]);
      expect((await photosOf(item.id)).map((p) => p.contentType)).toEqual(types);
      expect(await backend.keys()).toHaveLength(3);
    });

    it("refuses files that aren't JPEG, PNG or WebP images, whatever they claim to be", async () => {
      const item = await anItem();

      const gif = await upload(item.id, image.gif(), "coin.gif", "image/gif");
      const disguised = await upload(item.id, new TextEncoder().encode("not a photo at all"), "coin.jpg", "image/jpeg");

      expect(gif.status).toBe(415);
      expect(gif.body.error).toMatch(/JPEG, PNG or WebP/);
      expect(disguised.status).toBe(415);
      expect(await backend.keys()).toEqual([]);
      expect(await photosOf(item.id)).toEqual([]);
    });

    it("refuses photos over 10 MB, and accepts one of exactly 10 MB", async () => {
      const item = await anItem();

      const tooLarge = await upload(item.id, image.jpeg(MAX_PHOTO_BYTES + 1));
      expect(tooLarge.status).toBe(413);
      expect(tooLarge.body.error).toMatch(/too large/);
      expect(await backend.keys()).toEqual([]);

      const largest = await upload(item.id, image.jpeg(MAX_PHOTO_BYTES));
      expect(largest.status).toBe(201);
      expect(largest.body.photo.sizeBytes).toBe(MAX_PHOTO_BYTES);
    });

    it("refuses an empty file, a missing photo field and a body that isn't a form", async () => {
      const item = await anItem();

      const empty = await upload(item.id, new Uint8Array());
      const wrongField = new FormData();
      wrongField.set("picture", new File([image.jpeg()], "coin.jpg"));
      const missing = await api.form(`/api/items/${item.id}/photos`, wrongField);
      const json = await api.post(`/api/items/${item.id}/photos`, { photo: "coin.jpg" });

      expect(empty.status).toBe(400);
      expect(missing.status).toBe(400);
      expect(missing.body.error).toMatch(/“photo”/);
      expect(json.status).toBe(400);
      expect(await backend.keys()).toEqual([]);
    });

    it("404s for an Item that doesn't exist, and stores nothing", async () => {
      const response = await upload(MISSING_ID, image.jpeg());
      const notAnId = await upload("not-a-uuid", image.jpeg());

      expect(response.status).toBe(404);
      expect(notAnId.status).toBe(404);
      expect(await backend.keys()).toEqual([]);
    });
  });

  describe("viewing", () => {
    it("serves photos only through short-lived signed URLs", async () => {
      const item = await anItem();
      await upload(item.id, image.jpeg());
      const before = Date.now();

      const [photo] = await api.get(`/api/items/${item.id}/photos`).then((r) => r.body.photos);

      const expiresAt = new Date(photo.urlExpiresAt).getTime();
      expect(expiresAt).toBeGreaterThan(before);
      expect(expiresAt).toBeLessThanOrEqual(Date.now() + PHOTO_URL_TTL_SECONDS * 1000);
      expect(PHOTO_URL_TTL_SECONDS).toBeLessThanOrEqual(15 * 60);

      const read = await backend.fetchSigned(photo.url);
      if (read) {
        // The URL carries its own signature and lifetime...
        const url = new URL(photo.url);
        expect(url.searchParams.get("X-Amz-Expires")).toBe(String(PHOTO_URL_TTL_SECONDS));
        expect(read.status).toBe(200);
        // ...and without the signature, the private bucket refuses it.
        const unsigned = await backend.fetchSigned(`${url.origin}${url.pathname}`);
        expect(unsigned!.status).toBe(403);
        url.searchParams.set("X-Amz-Signature", "0".repeat(64));
        expect((await backend.fetchSigned(url.toString()))!.status).toBe(403);
      }
    });

    it("stops a signed URL working once it expires", async () => {
      const item = await anItem();
      await upload(item.id, image.jpeg());
      const [key] = await backend.keys();

      // The store signs for any lifetime; here a very short one, to watch it run out.
      const url = await backend.store.signedUrl(key, 1);
      const read = await backend.fetchSigned(url);
      if (!read) return; // the fake's URLs can't be fetched
      expect(read.status).toBe(200);
      await new Promise((resolve) => setTimeout(resolve, 2100));
      expect((await backend.fetchSigned(url))!.status).toBe(403);
    });

    it("lists nothing for an Item without photos, and 404s for an Item that doesn't exist", async () => {
      const item = await anItem();

      expect(await photosOf(item.id)).toEqual([]);
      expect((await api.get(`/api/items/${MISSING_ID}/photos`)).status).toBe(404);
    });
  });

  describe("deleting", () => {
    it("deletes one photo from the Item and the bucket", async () => {
      const item = await anItem();
      const keep = (await upload(item.id, image.jpeg())).body.photo;
      const remove = (await upload(item.id, image.png())).body.photo;
      const removedUrl = remove.url;

      const response = await api.delete(`/api/items/${item.id}/photos/${remove.id}`);

      expect(response.status).toBe(204);
      expect((await photosOf(item.id)).map((p) => p.id)).toEqual([keep.id]);
      expect(await backend.keys()).toEqual([`items/${item.id}/photos/${keep.id}`]);
      const read = await backend.fetchSigned(removedUrl);
      if (read) expect(read.status).toBe(404);
    });

    it("404s for a photo that doesn't exist or belongs to another Item", async () => {
      const item = await anItem();
      const other = await anItem();
      const photo = (await upload(item.id, image.jpeg())).body.photo;

      expect((await api.delete(`/api/items/${other.id}/photos/${photo.id}`)).status).toBe(404);
      expect((await api.delete(`/api/items/${item.id}/photos/${MISSING_ID}`)).status).toBe(404);
      expect((await api.delete(`/api/items/${item.id}/photos/not-a-uuid`)).status).toBe(404);
      expect(await backend.keys()).toHaveLength(1);
    });

    it("deletes an Item's photos with the Item, and leaves other Items' photos alone", async () => {
      const item = await anItem();
      const other = await anItem();
      await upload(item.id, image.jpeg());
      await upload(item.id, image.webp());
      const kept = (await upload(other.id, image.png())).body.photo;

      const response = await api.delete(`/api/items/${item.id}`);

      expect(response.status).toBe(204);
      expect((await api.get(`/api/items/${item.id}`)).status).toBe(404);
      expect(await backend.keys()).toEqual([`items/${other.id}/photos/${kept.id}`]);
      expect((await photosOf(other.id)).map((p) => p.id)).toEqual([kept.id]);
    });
  });

  it("keeps an Item's photos when it leaves the collection, and when it comes back", async () => {
    const item = await anItem();
    const photo = (await upload(item.id, image.jpeg())).body.photo;

    const sold = await api.put(`/api/items/${item.id}/status`, { status: "sold", date: "2026-11-01" });
    expect(sold.status).toBe(200);
    expect((await photosOf(item.id)).map((p) => p.id)).toEqual([photo.id]);
    // A Sold Item is history, but it can still gain and lose photos.
    const added = (await upload(item.id, image.png())).body.photo;
    expect((await api.delete(`/api/items/${item.id}/photos/${added.id}`)).status).toBe(204);

    expect((await api.put(`/api/items/${item.id}/status`, { status: "owned" })).status).toBe(200);
    expect((await photosOf(item.id)).map((p) => p.id)).toEqual([photo.id]);
    expect(await backend.keys()).toEqual([`items/${item.id}/photos/${photo.id}`]);
  });

  it("needs the collector's Cloudflare Access token, like every other request", async () => {
    const item = await anItem();
    await upload(item.id, image.jpeg());

    expect((await api.get(`/api/items/${item.id}/photos`, { token: null })).status).toBe(403);
    expect((await api.form(`/api/items/${item.id}/photos`, photoForm(image.jpeg()), { token: null })).status).toBe(403);
    expect(await backend.keys()).toHaveLength(1);
  });
});

describe("Item photos when storage fails", () => {
  let store: FakePhotoStore;

  beforeEach(() => {
    store = new FakePhotoStore();
    setPhotoStore(store);
  });

  afterEach(() => setPhotoStore(undefined));

  it("says so, and keeps the Item and its photos, when the bucket can't be reached", async () => {
    const item = await anItem();
    await upload(item.id, image.jpeg());
    store.failWith(new PhotoStoreUnavailable());

    const uploaded = await upload(item.id, image.jpeg());
    const deletedItem = await api.delete(`/api/items/${item.id}`);

    expect(uploaded.status).toBe(503);
    expect(uploaded.body.error).toMatch(/try again later/);
    expect(deletedItem.status).toBe(503);
    expect((await api.get(`/api/items/${item.id}`)).status).toBe(200);
    expect(store.objects.size).toBe(1);

    // Once the bucket is back, deleting the Item takes its photos with it.
    store.recover();
    expect((await api.delete(`/api/items/${item.id}`)).status).toBe(204);
    expect(store.objects.size).toBe(0);
  });

  it("explains that photos aren't set up when there's no bucket, and the rest of the app works", async () => {
    setPhotoStore(undefined); // the default: PHOTOS_BUCKET is empty in tests
    const item = await anItem();

    const uploaded = await upload(item.id, image.jpeg());

    expect(uploaded.status).toBe(503);
    expect(uploaded.body.error).toMatch(/PHOTOS_BUCKET/);
    // An Item without photos can still be deleted: there's nothing to remove from a bucket.
    expect((await api.delete(`/api/items/${item.id}`)).status).toBe(204);
  });
});
