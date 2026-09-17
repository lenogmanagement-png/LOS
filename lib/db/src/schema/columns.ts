import { customType } from "drizzle-orm/pg-core";

// Raw bytes, used for uploaded images (system previews, announcement banners).
export const bytea = customType<{ data: Buffer; driverData: Buffer }>({ dataType: () => "bytea" });
