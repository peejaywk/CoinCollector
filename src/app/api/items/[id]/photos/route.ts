import { addPhoto, InvalidPhoto, listPhotos, MAX_PHOTO_BYTES, PhotoTooLarge } from "@/collection/photos";
import { collectionProblem } from "@/collection/problems";
import { json } from "@/lib/http";

type Context = { params: Promise<{ id: string }> };

/** Room for the multipart wrapping around a photo of the largest size allowed. */
const MULTIPART_OVERHEAD_BYTES = 64 * 1024;

/** An Item's photos, each with a short-lived signed URL to show it. */
export async function GET(_request: Request, { params }: Context) {
  const { id } = await params;
  try {
    return json({ photos: await listPhotos(id) });
  } catch (error) {
    return collectionProblem(error);
  }
}

/** Uploads a photo of an Item: a multipart/form-data body with the image in the `photo` field. */
export async function POST(request: Request, { params }: Context) {
  const { id } = await params;
  try {
    return json({ photo: await addPhoto(id, await readPhoto(request)) }, 201);
  } catch (error) {
    return collectionProblem(error);
  }
}

async function readPhoto(request: Request): Promise<Uint8Array> {
  // Turn away anything obviously too large before reading it.
  const length = Number(request.headers.get("content-length"));
  if (length > MAX_PHOTO_BYTES + MULTIPART_OVERHEAD_BYTES) throw new PhotoTooLarge();
  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    throw new InvalidPhoto("Send the photo as multipart/form-data, in a field called “photo”");
  }
  const photo = form.get("photo");
  if (!(photo instanceof File)) throw new InvalidPhoto("Choose a photo to upload, in a field called “photo”");
  if (photo.size > MAX_PHOTO_BYTES) throw new PhotoTooLarge();
  return new Uint8Array(await photo.arrayBuffer());
}
