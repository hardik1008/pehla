import { defineConfig } from "vitest/config";
export default defineConfig({ test: { fileParallelism: false, testTimeout: 30_000, hookTimeout: 30_000, env: { NODE_ENV: "test", DATABASE_URL: process.env.TEST_DATABASE_URL ?? "postgres://postgres@localhost:5432/pehla_test", MEMBER_DOMAINS: "campus.example", ADMIN_EMAILS: "admin@campus.example" } } });
