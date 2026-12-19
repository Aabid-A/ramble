import { drafter } from "@/lib/drafting";
import { history } from "@/lib/history";
import { repoCatalog } from "@/lib/repos";
import { runGh } from "@/lib/repos/gh";
import { store } from "@/lib/store";
import { createTranscriber } from "@/lib/transcription";

import { handleRambles } from "./handler";

const transcriber = createTranscriber();

async function openIssues(repos: string[]) {
  const entries = await Promise.all(
    repos.map(async (repo) => {
      try {
        const out = await runGh([
          "issue",
          "list",
          "--repo",
          repo,
          "--state",
          "open",
          "--limit",
          "100",
          "--json",
          "number,title",
        ]);
        return [
          repo,
          JSON.parse(out) as { number: number; title: string }[],
        ] as const;
      } catch {
        return [repo, []] as const;
      }
    }),
  );
  return Object.fromEntries(entries);
}

const deps = {
  transcriber,
  drafter,
  store,
  history,
  gh: runGh,
  watched: async () => repoCatalog.watched(await store.readSettings()),
  openIssues,
};

export function GET(request: Request) {
  return handleRambles(request, deps);
}

export function POST(request: Request) {
  return handleRambles(request, deps);
}
