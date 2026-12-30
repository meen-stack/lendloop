/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import { api } from "./_generated/api";
import schema from "./schema";

export const modules = import.meta.glob([
  "./**/*.ts",
  "./_generated/*.js",
  "!./**/*.test.ts",
  "!./**/*.d.ts",
]);

export function setup() {
  const t = convexTest(schema, modules);
  async function as(name: string, email: string) {
    const user = t.withIdentity({ subject: email, name, email, emailVerified: true });
    const id = await user.mutation(api.users.sync, {});
    return Object.assign(user, { id: id! });
  }
  return { t, as };
}

export const TODAY = new Date().toISOString().slice(0, 10);
export function day(offset: number) {
  return new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);
}
