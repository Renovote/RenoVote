// Minimal ambient types for the Cloudflare Workers bindings this codebase
// actually touches (D1, R2, ExecutionContext), used instead of the full
// @cloudflare/workers-types package.
//
// That package is script-style (no top-level export/import), so every
// interface in it — including its global `Response`/`Request`/`fetch`
// overrides — becomes a global ambient declaration for the WHOLE program the
// moment any file references it, via `/// <reference types="..." />` or
// tsconfig's `types` array; there's no way to import just the D1/R2 names
// from it. Its `Response.json<T>(): Promise<T>` (no default for T) made every
// unannotated `res.json()` call in the entire codebase — including
// client/src and tests, nothing to do with Workers — infer as `unknown`
// instead of `any`, which is where most of this repo's tsc error count was
// coming from. Declaring just what we use here avoids that entirely.
//
// Shapes only cover what server/db.ts, server/sql-bootstrap.ts,
// server/storage/r2-asset-storage.ts, and server/worker-entry.ts actually
// call — this is not a general-purpose Workers types file.

interface D1Result<T = unknown> {
  results?: T[];
  success: boolean;
  meta: Record<string, unknown>;
}

interface D1PreparedStatement {
  bind(...values: unknown[]): D1PreparedStatement;
  run<T = unknown>(): Promise<D1Result<T>>;
  all<T = unknown>(): Promise<D1Result<T>>;
}

interface D1Database {
  prepare(query: string): D1PreparedStatement;
  batch<T = unknown>(statements: D1PreparedStatement[]): Promise<D1Result<T>[]>;
}

interface R2HTTPMetadata {
  contentType?: string;
}

interface R2Object {
  key: string;
  uploaded: Date;
  size: number;
  etag?: string;
  httpMetadata?: R2HTTPMetadata;
  range?: { offset: number; length: number };
}

interface R2ObjectBody extends R2Object {
  body: ReadableStream;
}

interface R2Bucket {
  put(key: string, value: BodyInit | null, options?: { httpMetadata?: R2HTTPMetadata }): Promise<R2Object>;
  get(key: string, options?: { range?: { offset?: number; length?: number; suffix?: number } }): Promise<R2ObjectBody | null>;
  head(key: string): Promise<R2Object | null>;
  delete(key: string): Promise<void>;
  list(options?: { prefix?: string; cursor?: string; limit?: number }): Promise<{ objects: R2Object[]; truncated: boolean; cursor?: string }>;
}

// Not declared here: server/worker-entry.ts uses Hono's own ExecutionContext
// type (import type { ExecutionContext } from "hono"), which is what
// app.fetch()'s third parameter actually expects — declaring a second,
// slightly different global ExecutionContext here would just recreate the
// same "two incompatible types with the same name" problem this file exists
// to avoid.
