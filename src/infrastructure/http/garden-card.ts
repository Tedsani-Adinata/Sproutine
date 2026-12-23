import type {
  BinaryFileDownloader,
  GardenCardPayload,
  GardenCardRenderer,
} from "@/application/garden-card";
import { downloadBlobFile } from "../browser/download";

const DEFAULT_EXPORT_CARD_ERROR = "Could not generate garden card image.";

export function createHttpGardenCardRenderer(
  fetchImpl?: typeof fetch,
  errorMessage = DEFAULT_EXPORT_CARD_ERROR,
): GardenCardRenderer {
  const runFetch: typeof fetch = fetchImpl ?? ((...args) => fetch(...args));

  return {
    async renderCardPng(payload: GardenCardPayload): Promise<Blob> {
      const response = await runFetch("/share/card", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      if (!response.ok) {
        throw new Error(errorMessage);
      }

      return response.blob();
    },
  };
}

export const browserBinaryFileDownloader: BinaryFileDownloader = {
  downloadBlob: downloadBlobFile,
};
