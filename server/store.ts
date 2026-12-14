import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import type { ContributionPlan } from "./domain.js";

export interface PlanStore {
  list(): Promise<ContributionPlan[]>;
  get(id: string): Promise<ContributionPlan | undefined>;
  put(plan: ContributionPlan): Promise<void>;
}

export class JsonPlanStore implements PlanStore {
  private readonly path: string;
  private plans = new Map<string, ContributionPlan>();
  private loaded?: Promise<void>;
  private writeQueue: Promise<void> = Promise.resolve();

  constructor(path = join(process.cwd(), ".data", "plans.json")) {
    this.path = path;
  }

  private load(): Promise<void> {
    this.loaded ??= (async () => {
      try {
        const content = await readFile(this.path, "utf8");
        const parsed: unknown = JSON.parse(content);
        if (Array.isArray(parsed)) {
          this.plans = new Map(
            parsed
              .filter((item): item is ContributionPlan =>
                Boolean(item && typeof item === "object" && "id" in item),
              )
              .map((plan) => [plan.id, plan]),
          );
        }
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
      }
    })();
    return this.loaded;
  }

  async list(): Promise<ContributionPlan[]> {
    await this.load();
    return [...this.plans.values()].sort((a, b) =>
      b.createdAt.localeCompare(a.createdAt),
    );
  }

  async get(id: string): Promise<ContributionPlan | undefined> {
    await this.load();
    return this.plans.get(id);
  }

  async put(plan: ContributionPlan): Promise<void> {
    await this.load();
    this.plans.set(plan.id, plan);
    this.writeQueue = this.writeQueue.then(async () => {
      await mkdir(dirname(this.path), { recursive: true });
      const temporary = `${this.path}.tmp`;
      await writeFile(
        temporary,
        JSON.stringify([...this.plans.values()], null, 2),
        "utf8",
      );
      await rename(temporary, this.path);
    });
    await this.writeQueue;
  }
}

export class MemoryPlanStore implements PlanStore {
  private plans = new Map<string, ContributionPlan>();
  async list() {
    return [...this.plans.values()];
  }
  async get(id: string) {
    return this.plans.get(id);
  }
  async put(plan: ContributionPlan) {
    this.plans.set(plan.id, structuredClone(plan));
  }
}
