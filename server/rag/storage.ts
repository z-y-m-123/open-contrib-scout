import { Pool } from "pg";
import { createClient } from "redis";
import { createHash } from "node:crypto";
import type { ContributionPlan } from "../domain.js";
import type { PlanStore } from "../store.js";
import type { Models } from "./ollama.js";

export class Database implements PlanStore {
  pool: Pool;
  ready?: Promise<unknown>;
  cache?: ReturnType<typeof createClient>;
  constructor(url: string, redis?: string) {
    this.pool = new Pool({
      connectionString: url,
      connectionTimeoutMillis: 3000,
      allowExitOnIdle: true,
    });
    if (redis) {
      this.cache = createClient({
        url: redis,
        socket: { reconnectStrategy: false, connectTimeout: 2000 },
      });
      this.cache.on("error", () => {});
    }
  }
  async connect() {
    this.ready ??= this.pool
      .query(
        "CREATE EXTENSION IF NOT EXISTS vector; CREATE TABLE IF NOT EXISTS scout_plans(id text PRIMARY KEY, data jsonb NOT NULL); CREATE TABLE IF NOT EXISTS scout_vectors(id text PRIMARY KEY, embedding vector NOT NULL)",
      )
      .catch((e) => {
        this.ready = undefined;
        throw e;
      });
    await this.ready;
  }
  async list() {
    await this.connect();
    return (
      await this.pool.query(
        "SELECT data FROM scout_plans ORDER BY data->>'createdAt' DESC",
      )
    ).rows.map((x) => x.data as ContributionPlan);
  }
  async get(id: string) {
    await this.connect();
    return (
      await this.pool.query("SELECT data FROM scout_plans WHERE id=$1", [id])
    ).rows[0]?.data as ContributionPlan | undefined;
  }
  async put(p: ContributionPlan) {
    await this.connect();
    await this.pool.query(
      "INSERT INTO scout_plans VALUES ($1,$2) ON CONFLICT(id) DO UPDATE SET data=excluded.data",
      [p.id, p],
    );
  }
  async close() {
    if (this.cache?.isOpen) this.cache.destroy();
    await this.pool.end();
  }
  persistent(models: Models): Models {
    const keys = (input: string[]) =>
      input.map(
        (t) =>
          "scout:" +
          createHash("sha256")
            .update(JSON.stringify([models.embedding, t]))
            .digest("hex"),
      );
    const embed: Models["embed"] = async (input) => {
      await this.connect();
      const ids = keys(input);
      const map = new Map<string, number[]>();
      const cache = this.cache;
      if (cache)
        try {
          if (!cache.isOpen) await cache.connect();
          const rows = await cache.mGet(ids);
          rows.forEach((r, i) => {
            if (r) map.set(ids[i], JSON.parse(r));
          });
        } catch {
          /* Redis is optional */
        }
      const missing = ids.filter((id) => !map.has(id));
      if (missing.length) {
        const db = await this.pool.query(
          "SELECT id,embedding::text FROM scout_vectors WHERE id=ANY($1)",
          [missing],
        );
        for (const row of db.rows) map.set(row.id, JSON.parse(row.embedding));
        const pending = [...new Set(missing.filter((id) => !map.has(id)))];
        if (pending.length) {
          const vectors = await models.embed(
            pending.map((id) => input[ids.indexOf(id)]),
          );
          await this.pool.query(
            "INSERT INTO scout_vectors SELECT id, v::vector FROM unnest($1::text[], $2::text[]) AS x(id,v) ON CONFLICT DO NOTHING",
            [pending, vectors.map((v) => JSON.stringify(v))],
          );
          pending.forEach((id, i) => map.set(id, vectors[i]));
        }
        if (cache?.isReady)
          await Promise.all(
            missing.map((id) =>
              cache.set(id, JSON.stringify(map.get(id)), { EX: 3600 }),
            ),
          ).catch(() => {});
      }
      return ids.map((id) => map.get(id)!);
    };
    embed.similarity = async (input) => {
      const [q] = await embed(input);
      const ids = keys(input.slice(1));
      const result = await this.pool.query(
        "SELECT 1-(v.embedding <=> $1::vector) AS score FROM unnest($2::text[]) WITH ORDINALITY AS candidates(id,ord) JOIN scout_vectors v ON candidates.id=v.id ORDER BY ord",
        [JSON.stringify(q), ids],
      );
      return result.rows.map((row) => Number(row.score));
    };
    return { ...models, embed };
  }
}
