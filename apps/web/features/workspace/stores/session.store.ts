import { create } from "zustand";
import { devtools } from "zustand/middleware";

import type { AgentConfig, AgentProvider } from "@velogen/shared";

import type { PostSummary, SessionSummary } from "../types";

interface SessionState {
  agents: AgentConfig[];
  sessions: SessionSummary[];
  posts: PostSummary[];
  selectedSessionId: string;
  sessionTitle: string;
  tone: string;
  format: string;
  provider: AgentProvider;
}

interface SessionActions {
  setAgents: (agents: AgentConfig[]) => void;
  setSessions: (sessions: SessionSummary[]) => void;
  setPosts: (posts: PostSummary[]) => void;
  setSelectedSessionId: (id: string) => void;
  setSessionTitle: (title: string) => void;
  setTone: (tone: string) => void;
  setFormat: (format: string) => void;
  setProvider: (provider: AgentProvider) => void;
}

export const useSessionStore = create<SessionState & SessionActions>()(
  devtools(
    (set) => ({
      agents: [],
      sessions: [],
      posts: [],
      selectedSessionId: "",
      sessionTitle: "Weekly Engineering Digest",
      tone: "",
      format: "",
      provider: "mock",
      setAgents: (agents) => set({ agents }),
      setSessions: (sessions) => set({ sessions }),
      setPosts: (posts) => set({ posts }),
      setSelectedSessionId: (id) => set({ selectedSessionId: id }),
      setSessionTitle: (title) => set({ sessionTitle: title }),
      setTone: (tone) => set({ tone }),
      setFormat: (format) => set({ format }),
      setProvider: (provider) => set({ provider })
    }),
    { name: "velogen/session" }
  )
);
