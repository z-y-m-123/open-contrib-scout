import { indexGit, publishIndex, loadIndex } from "./rag/repository.js";
const [repo, dir, ref] = process.argv.slice(2);
if (!repo || !dir) throw Error("Expected owner/repo and local Git path");
const snapshot = indexGit(dir, repo, ref, await loadIndex(repo));
await publishIndex(snapshot);
console.log({
  repo,
  commit: snapshot.commit,
  indexed: snapshot.files.length,
  skipped: snapshot.skipped,
  reused: snapshot.reused,
});
