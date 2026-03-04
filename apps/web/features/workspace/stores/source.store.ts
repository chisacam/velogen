import { create } from "zustand";
import { devtools } from "zustand/middleware";

import type { SourceSummary } from "@velogen/shared";

import type { SessionSource } from "../types";

interface SourceState {
  sources: SourceSummary[];
  sessionSources: SessionSource[];
  repoName: string;
  repoPath: string;
  repoUrl: string;
  repoMonths: string;
  repoCommitters: string;
  notionName: string;
  notionPageId: string;
  notionToken: string;
  notionMonths: string;
}

interface SourceActions {
  setSources: (sources: SourceSummary[]) => void;
  setSessionSources: (sources: SessionSource[]) => void;
  setRepoName: (v: string) => void;
  setRepoPath: (v: string) => void;
  setRepoUrl: (v: string) => void;
  setRepoMonths: (v: string) => void;
  setRepoCommitters: (v: string) => void;
  setNotionName: (v: string) => void;
  setNotionPageId: (v: string) => void;
  setNotionToken: (v: string) => void;
  setNotionMonths: (v: string) => void;
}

export const useSourceStore = create<SourceState & SourceActions>()(
  devtools(
    (set) => ({
      sources: [],
      sessionSources: [],
      repoName: "My Repo",
      repoPath: "",
      repoUrl: "",
      repoMonths: "3",
      repoCommitters: "",
      notionName: "Product Notes",
      notionPageId: "",
      notionToken: "",
      notionMonths: "3",
      setSources: (sources) => set({ sources }),
      setSessionSources: (sources) => set({ sessionSources: sources }),
      setRepoName: (v) => set({ repoName: v }),
      setRepoPath: (v) => set({ repoPath: v }),
      setRepoUrl: (v) => set({ repoUrl: v }),
      setRepoMonths: (v) => set({ repoMonths: v }),
      setRepoCommitters: (v) => set({ repoCommitters: v }),
      setNotionName: (v) => set({ notionName: v }),
      setNotionPageId: (v) => set({ notionPageId: v }),
      setNotionToken: (v) => set({ notionToken: v }),
      setNotionMonths: (v) => set({ notionMonths: v })
    }),
    { name: "velogen/source" }
  )
);
