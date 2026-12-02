import { deletePhoto } from "@/collection/photos";
import { collectionProblem } from "@/collection/problems";

type Context = { params: Promise<{ id: string; photoId: string }> };

/** Deletes a photo of an Item, from the photo bucket too. */
export async function DELETE(_request: Request, { params }: Context) {
  const { id, photoId } = await params;
  try {
    await deletePhoto(id, photoId);
    return new Response(null, { status: 204 });
  } catch (error) {
    return collectionProblem(error);
  }
}
