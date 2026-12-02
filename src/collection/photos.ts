// Item photos: the collector's own photos of an Item, from a phone camera or a file. The images
// live in the photo store (an S3 bucket); the database keeps one row per photo with its object key.
// Photos are only ever shown through short-lived signed URLs.
import { randomUUID } from "node:crypto";
import { asc, and, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db/client";
import { itemPhotos, items } from "@/db/schema";
import { getPhotoStore } from "@/photos/photos";
import { ItemNotFound } from "./items";

/** The largest photo accepted: 10 MiB, plenty for a phone camera's JPEG. */
export const MAX_PHOTO_BYTES = 10 * 1024 * 1024;

/** How long a signed photo URL works for. */
export const PHOTO_URL_TTL_SECONDS = 5 * 60;

/**
 * The image types accepted, recognised by their content rather than the name or declared type.
 * Browsers convert a phone camera's HEIC photos to JPEG when the file input asks only for these.
 */
export const PHOTO_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;
export type PhotoType = (typeof PHOTO_TYPES)[number];

export type ItemPhoto = {
  id: string;
  contentType: PhotoType;
  sizeBytes: number;
  createdAt: string;
  /** A signed URL for the image. It stops working at `urlExpiresAt`; list the photos again for a fresh one. */
  url: string;
  urlExpiresAt: string;
};

export class PhotoNotFound extends Error {
  constructor() {
    super("Photo not found");
  }
}

/** No photo, or an empty one. */
export class InvalidPhoto extends Error {}

export class PhotoTooLarge extends Error {
  constructor() {
    super(`That photo is too large: the limit is ${MAX_PHOTO_BYTES / 1024 / 1024} MB`);
  }
}

export class UnsupportedPhotoType extends Error {
  constructor() {
    super("That file isn't a JPEG, PNG or WebP image");
  }
}

// Reading

/** An Item's photos, oldest first, each with a fresh signed URL. */
export async function listPhotos(itemId: string): Promise<ItemPhoto[]> {
  await requireItem(itemId);
  const rows = await getDb()
    .select()
    .from(itemPhotos)
    .where(eq(itemPhotos.itemId, itemId))
    .orderBy(asc(itemPhotos.createdAt), asc(itemPhotos.id));
  return Promise.all(rows.map(toPhoto));
}

// Writing

/** Adds a photo to an Item. The image goes to the photo store before its row is recorded. */
export async function addPhoto(itemId: string, image: Uint8Array): Promise<ItemPhoto> {
  await requireItem(itemId);
  const contentType = checkImage(image);
  const id = randomUUID();
  const objectKey = `items/${itemId}/photos/${id}`;
  const store = getPhotoStore();
  await store.put(objectKey, image, contentType);
  try {
    const row = await getDb().transaction(async (tx) => {
      // Hold the Item so it can't be deleted (with its photos) before this one is recorded.
      const [item] = await tx.select({ id: items.id }).from(items).where(eq(items.id, itemId)).for("share");
      if (!item) throw new ItemNotFound();
      const [created] = await tx
        .insert(itemPhotos)
        .values({ id, itemId, objectKey, contentType, sizeBytes: image.byteLength })
        .returning();
      return created;
    });
    return toPhoto(row);
  } catch (error) {
    // Nothing points at the object now, so don't leave it in the bucket.
    await store.delete([objectKey]).catch(() => {});
    throw error;
  }
}

/** Deletes one photo: the image from the photo store, then its row. */
export async function deletePhoto(itemId: string, photoId: string): Promise<void> {
  if (!isUuid(itemId) || !isUuid(photoId)) throw new PhotoNotFound();
  await getDb().transaction(async (tx) => {
    const [photo] = await tx
      .select({ objectKey: itemPhotos.objectKey })
      .from(itemPhotos)
      .where(and(eq(itemPhotos.id, photoId), eq(itemPhotos.itemId, itemId)))
      .for("update");
    if (!photo) throw new PhotoNotFound();
    // If the store fails, the transaction rolls back and the photo stays, so it can be tried again.
    await getPhotoStore().delete([photo.objectKey]);
    await tx.delete(itemPhotos).where(eq(itemPhotos.id, photoId));
  });
}

type Transaction = Parameters<Parameters<ReturnType<typeof getDb>["transaction"]>[0]>[0];

/**
 * Deletes every photo of an Item from the photo store, inside the transaction that deletes the
 * Item (whose rows then go by cascade). The Item must already be locked for update, so no photo
 * can be added meanwhile.
 */
export async function deleteItemPhotos(tx: Transaction, itemId: string): Promise<void> {
  const photos = await tx
    .select({ objectKey: itemPhotos.objectKey })
    .from(itemPhotos)
    .where(eq(itemPhotos.itemId, itemId));
  if (photos.length > 0) await getPhotoStore().delete(photos.map((photo) => photo.objectKey));
}

// Rules

/** Checks an upload's size and recognises its type from its first bytes. */
export function checkImage(image: Uint8Array): PhotoType {
  if (image.byteLength === 0) throw new InvalidPhoto("That photo is empty");
  if (image.byteLength > MAX_PHOTO_BYTES) throw new PhotoTooLarge();
  const type = sniff(image);
  if (!type) throw new UnsupportedPhotoType();
  return type;
}

function sniff(bytes: Uint8Array): PhotoType | null {
  const startsWith = (signature: number[], offset = 0) =>
    bytes.length >= offset + signature.length && signature.every((byte, i) => bytes[offset + i] === byte);
  const ascii = (text: string) => [...text].map((char) => char.charCodeAt(0));
  if (startsWith([0xff, 0xd8, 0xff])) return "image/jpeg";
  if (startsWith([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return "image/png";
  if (startsWith(ascii("RIFF")) && startsWith(ascii("WEBP"), 8)) return "image/webp";
  return null;
}

async function requireItem(itemId: string) {
  if (!isUuid(itemId)) throw new ItemNotFound();
  const [item] = await getDb().select({ id: items.id }).from(items).where(eq(items.id, itemId));
  if (!item) throw new ItemNotFound();
}

// Shapes

async function toPhoto(row: typeof itemPhotos.$inferSelect): Promise<ItemPhoto> {
  const expiresAt = new Date(Date.now() + PHOTO_URL_TTL_SECONDS * 1000);
  return {
    id: row.id,
    contentType: row.contentType as PhotoType,
    sizeBytes: row.sizeBytes,
    createdAt: row.createdAt.toISOString(),
    url: await getPhotoStore().signedUrl(row.objectKey, PHOTO_URL_TTL_SECONDS),
    urlExpiresAt: expiresAt.toISOString(),
  };
}

function isUuid(value: string) {
  return z.uuid().safeParse(value).success;
}
