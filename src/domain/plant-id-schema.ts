import { z } from "zod";
import { PLANT_IDS } from "./plants";
import type { PlantId } from "./types";

const PLANT_ID_VALUES = [...PLANT_IDS] as [PlantId, ...PlantId[]];

export const plantIdSchema = z.enum(PLANT_ID_VALUES);
