import { query } from "./_generated/server";

/** Public: what the team has changed on the /classes index. */
export const get = query({
  args: {},
  handler: async (ctx) => ({
    hidden: (await ctx.db.query("hiddenClasses").collect()).map((h) => h.key),
    custom: (await ctx.db.query("customClasses").collect()).map((c) => ({ id: c._id, name: c.name, code: c.code, level: c.level, group: c.group, meta: c.meta })),
  }),
});
