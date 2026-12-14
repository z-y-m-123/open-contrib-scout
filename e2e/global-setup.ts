import { rm } from "node:fs/promises";
import { resolve } from "node:path";

export default async function globalSetup() {
  const path = resolve(process.cwd(), ".data", "e2e-plans.json");
  await rm(path, { force: true });
  return async () => rm(path, { force: true });
}
