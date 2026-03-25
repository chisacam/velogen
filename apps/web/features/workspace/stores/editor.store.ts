import { create } from "zustand";
import { devtools } from "zustand/middleware";

import type { EditorMode, GeneratedPost, PostRevision } from "../types";

interface EditorState {
  generatedPost: GeneratedPost | null;
  selectedPostId: string;
  activeRevisionId: string | null;
  editorMode: EditorMode;
  postTitleDraft: string;
  postBodyDraft: string;
  postStatusDraft: "draft" | "published";
  refinedPostBody: string | null;
  revisions: PostRevision[];
  flashHeading: boolean;
  flashCitation: boolean;
  genPanelOpen: boolean;
}

interface EditorActions {
  setGeneratedPost: (post: GeneratedPost | null) => void;
  setSelectedPostId: (id: string) => void;
  setActiveRevisionId: (id: string | null) => void;
  setEditorMode: (mode: EditorMode) => void;
  setPostTitleDraft: (title: string) => void;
  setPostBodyDraft: (body: string | ((prev: string) => string)) => void;
  setPostBodyDraftDebounced: (body: string) => void;
  setPostStatusDraft: (status: "draft" | "published") => void;
  setRefinedPostBody: (body: string | null | ((prev: string | null) => string | null)) => void;
  setRevisions: (revisions: PostRevision[]) => void;
  setFlashHeading: (v: boolean) => void;
  setFlashCitation: (v: boolean) => void;
  setGenPanelOpen: (open: boolean) => void;
}

export const useEditorStore = create<EditorState & EditorActions>()(
  devtools(
    (set, get) => {
      let debounceTimer: number | null = null;

      return {
        generatedPost: null,
        selectedPostId: "",
        activeRevisionId: null,
        editorMode: "split",
        postTitleDraft: "",
        postBodyDraft: "",
        postStatusDraft: "draft",
        refinedPostBody: null,
        revisions: [],
        flashHeading: false,
        flashCitation: false,
        genPanelOpen: true,
        setGeneratedPost: (post) => set({ generatedPost: post }),
        setSelectedPostId: (id) => set({ selectedPostId: id }),
        setActiveRevisionId: (id) => set({ activeRevisionId: id }),
        setEditorMode: (mode) => set({ editorMode: mode }),
        setPostTitleDraft: (title) => set({ postTitleDraft: title }),
        setPostBodyDraft: (body) =>
          set((state) => ({
            postBodyDraft: typeof body === "function" ? body(state.postBodyDraft) : body
          })),
        setPostBodyDraftDebounced: (body) => {
          if (debounceTimer !== null) {
            window.clearTimeout(debounceTimer);
          }
          debounceTimer = window.setTimeout(() => {
            set({ postBodyDraft: body });
            debounceTimer = null;
          }, 300);
        },
        setPostStatusDraft: (status) => set({ postStatusDraft: status }),
        setRefinedPostBody: (body) =>
          set((state) => ({
            refinedPostBody: typeof body === "function" ? body(state.refinedPostBody) : body
          })),
        setRevisions: (revisions) => set({ revisions }),
        setFlashHeading: (v) => set({ flashHeading: v }),
        setFlashCitation: (v) => set({ flashCitation: v }),
        setGenPanelOpen: (open) => set({ genPanelOpen: open })
      };
    },
    { name: "velogen/editor" }
  )
);
