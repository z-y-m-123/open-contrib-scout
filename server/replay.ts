import { git, indexGit, rankFiles, type Snapshot } from "./rag/repository.js";
const commits = [
  "9c85a25c02e83ad16e1561d02c8ede652f0ef15b",
  "b4ab7d65d7724d9309b6faaaf82ad492da2a6d35",
  "90ec6206d3275fdf2787f2028c6f48a2d92e8042",
  "9d8223d92ee81137a50a28eb6ad55a096791091d",
  "18e5985b8a9d5e8423db0a9121f22bdaecd5b120",
  "ae6dd37680e3a00618d6c8a3e522f0ee4eeba1a4",
  "9a34acf03cb818ff3f8bc40e44176e277a25cbb9",
  "1c6f1b0fe4000977b9a7b4f34097e4d527dd9824",
];
let previous: Snapshot | undefined;
const dir = process.argv[2] ?? ".data/express";
const rows = commits.map((commit) => {
  const title = git(dir, "show", "-s", "--format=%s", commit).trim();
  const query = title.replace(/\s*\(#\d+\)$/, "");
  const base = indexGit(dir, "expressjs/express", commit + "^1", previous);
  previous = base;
  const predicted = rankFiles(base, query)
    .slice(0, 5)
    .map((x) => x.file.name);
  const expected = git(dir, "diff", "--name-only", base.commit, commit)
    .split("\n")
    .filter((p) => p.endsWith(".js"));
  if (!expected.length) throw Error("Missing reference files");
  const rank = predicted.findIndex((x) => expected.includes(x)) + 1;
  return {
    title,
    commit,
    base: base.commit,
    files: base.files.length,
    predicted,
    expected,
    rank,
    recall:
      expected.filter((x) => predicted.includes(x)).length / expected.length,
  };
});
const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
console.log(
  JSON.stringify(
    {
      dataset: "expressjs/express • squash subject to changed JS files",
      recallAt5: mean(rows.map((r) => r.recall)),
      mrrAt5: mean(rows.map((r) => (r.rank ? 1 / r.rank : 0))),
      rows,
    },
    null,
    2,
  ),
);
