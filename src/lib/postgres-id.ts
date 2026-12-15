import { z } from "zod";

// PostgreSQL also stores canonical UUID strings with non-RFC variant bits (e.g. seeded c000 IDs).
export const postgresId = z.guid();
