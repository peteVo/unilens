import { libraryVisualPngBytes, libraryVisualRegionSide } from "../../../packages/core/library-visual";

export const pngPrefix = "data:image/png;base64,";

export async function boundedPdfImage(source: HTMLCanvasElement, signal: AbortSignal) {
  const crop = document.createElement("canvas");
  const context = crop.getContext("2d");
  if (!context) throw new Error("Image preview is unavailable");
  let scale = Math.min(1, libraryVisualRegionSide / Math.max(source.width, source.height));
  for (let attempt = 0; attempt < 8; attempt++) {
    signal.throwIfAborted();
    crop.width = Math.max(1, Math.floor(source.width * scale));
    crop.height = Math.max(1, Math.floor(source.height * scale));
    context.drawImage(source, 0, 0, crop.width, crop.height);
    const png = await new Promise<Blob | null>((resolve) => crop.toBlob(resolve, "image/png"));
    signal.throwIfAborted();
    if (!png || png.type !== "image/png") throw new Error("Could not encode the page image");
    if (png.size <= libraryVisualPngBytes) {
      const data = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(new Error("Could not read the page image"));
        reader.readAsDataURL(png);
      });
      signal.throwIfAborted();
      if (!data.startsWith(pngPrefix)) throw new Error("Invalid image preview");
      return data;
    }
    scale *= 0.75;
  }
  throw new Error("Page image exceeds the size limit");
}
