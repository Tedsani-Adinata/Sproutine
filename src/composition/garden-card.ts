import { createGardenCardExporter } from "@/application/garden-card";
import {
  browserBinaryFileDownloader,
  createHttpGardenCardRenderer,
} from "@/infrastructure/http/garden-card";
import { messages } from "@/presentation/i18n/en";

export {
  buildGardenCardPayload,
  createGardenCardExporter,
  gardenCardPayloadSchema,
  gardenCardPlantSchema,
  type BinaryFileDownloader,
  type BuildGardenCardParams,
  type GardenCardExporter,
  type GardenCardPayload,
  type GardenCardPlant,
  type GardenCardRenderer,
} from "@/application/garden-card";

export const defaultGardenCardExporter = createGardenCardExporter({
  renderer: createHttpGardenCardRenderer(undefined, messages.share.exportCardError),
  downloader: browserBinaryFileDownloader,
});
