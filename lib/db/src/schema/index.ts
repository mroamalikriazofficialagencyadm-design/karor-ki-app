// Export your models here. Add one export per file
// export * from "./posts";
//
// Each model/table should ideally be split into different files.
// Each model/table should define a Drizzle table, insert schema, and types:
//
//   import { pgTable, text, serial } from "drizzle-orm/pg-core";
//   import { createInsertSchema } from "drizzle-zod";
//   import { z } from "zod/v4";
//
//   export const postsTable = pgTable("posts", {
//     id: serial("id").primaryKey(),
//     title: text("title").notNull(),
//   });
//
//   export const insertPostSchema = createInsertSchema(postsTable).omit({ id: true });
//   export type InsertPost = z.infer<typeof insertPostSchema>;
//   export type Post = typeof postsTable.$inferSelect;

export * from "./profiles";
export * from "./ugc";
export * from "./support";
export * from "./content";
export * from "./malik";
export * from "./media-library";
export * from "./bot-config";
export * from "./self-healing";
export * from "./dmca";
export * from "./admin-wallet";
export * from "./site-settings";
export * from "./admin-notifications";
export * from "./server-configs";
export * from "./vps-configs";