import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, it } from "vitest";
import { buildSetupSql } from "../scripts/build-setup-sql.mjs";

it("supabase/setup_all.sql khớp với các migration (chạy `npm run setup-sql` nếu lệch)", () => {
  const file = readFileSync(join(__dirname, "..", "..", "supabase", "setup_all.sql"), "utf8");
  expect(file).toBe(buildSetupSql());
});
