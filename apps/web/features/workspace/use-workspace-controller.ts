"use client";

import { FormEvent, useCallback, useEffect, useMemo, useRef } from "react";
import type {
  AgentConfig,
  BlogReviewResult,
  GenerationClarificationAnswer,
  GenerationClarificationContext,
  GenerationClarificationQuestion,
  GenerationClarificationResponse,
  SourceSummary
} from "@velogen/shared";

import { API_BASE, apiRequest } from "../../lib/api-client";
import { PERIOD_OPTIONS } from "./constants";
import { useEditorStore } from "./stores/editor.store";
import { useGenerationStore } from "./stores/generation.store";
import { useReviewStore } from "./stores/review.store";
import { useSessionStore } from "./stores/session.store";
import { useSourceStore } from "./stores/source.store";
import { useUiStore } from "./stores/ui.store";
import type {
  GenerationConversationTurn,
  GenerationMode,
  GeneratedPost,
  PostSummary,
  PostRevision,
  PostRevisionDetail,
  SessionSource,
  SessionSummary,
  WorkspaceNavItem
} from "./types";
import { buildMarkdownFileName, extractTitleFromMarkdown, formatSourceDisplayValue } from "./utils";

const NAV_ITEMS: WorkspaceNavItem[] = [
  { key: "session", icon: "S", label: "Session" },
  { key: "sources", icon: "R", label: "Sources" },
  { key: "editor", icon: "E", label: "Editor" },
  { key: "posts", icon: "P", label: "Posts" }
];

const CLARIFICATION_CONVERSATION_STORAGE_KEY = "velogen:clarification-conversations:v2";

type AgentConversationTurn = Extract<GenerationConversationTurn, { role: "agent" }>;
type UserConversationTurn = Extract<GenerationConversationTurn, { role: "user" }>;

function buildConversationThreadKey(
  sessionId: string,
  postId: string | null,
  revisionId: string | null,
  mode: GenerationMode
): string {
  if (!sessionId) {
    return "";
  }

  if (mode === "new" || !postId) {
    return `${sessionId}:draft:new`;
  }

  return `${sessionId}:post:${postId}:revision:${revisionId ?? "head"}`;
}

function mergeConversationTurns(
  existing: GenerationConversationTurn[],
  incoming: GenerationConversationTurn[]
): GenerationConversationTurn[] {
  const byId = new Map<string, GenerationConversationTurn>();
  for (const turn of [...existing, ...incoming]) {
    byId.set(turn.id, turn);
  }
  return Array.from(byId.values());
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function normalizeStoredQuestion(value: unknown): GenerationClarificationQuestion | null {
  if (!isRecord(value)) {
    return null;
  }

  const id = typeof value.id === "string" ? value.id : "";
  const question = typeof value.question === "string" ? value.question : "";
  const rationale = typeof value.rationale === "string" ? value.rationale : undefined;

  if (!id || !question) {
    return null;
  }

  if (rationale) {
    return { id, question, rationale };
  }

  return { id, question };
}

function normalizeStoredAnswer(value: unknown): GenerationClarificationAnswer | null {
  if (!isRecord(value)) {
    return null;
  }

  const questionId = typeof value.questionId === "string" ? value.questionId : "";
  const question = typeof value.question === "string" ? value.question : "";
  const answer = typeof value.answer === "string" ? value.answer : "";

  if (!questionId || !question || !answer) {
    return null;
  }

  return {
    questionId,
    question,
    answer
  };
}

function normalizeStoredTurn(value: unknown): GenerationConversationTurn | null {
  if (!isRecord(value)) {
    return null;
  }

  const id = typeof value.id === "string" ? value.id : "";
  const role = value.role;

  if (!id || (role !== "agent" && role !== "user")) {
    return null;
  }

  if (role === "agent") {
    const message = typeof value.message === "string" ? value.message : "";
    const questions = Array.isArray(value.questions)
      ? value.questions
          .map((question) => normalizeStoredQuestion(question))
          .filter((question): question is GenerationClarificationQuestion => question !== null)
      : [];

    return {
      id,
      role,
      message,
      questions
    };
  }

  const answers = Array.isArray(value.answers)
    ? value.answers
        .map((answer) => normalizeStoredAnswer(answer))
        .filter((answer): answer is GenerationClarificationAnswer => answer !== null)
    : [];

  return {
    id,
    role,
    answers
  };
}

function buildClarificationFromConversation(
  turns: GenerationConversationTurn[],
  lastAgentTurn: AgentConversationTurn
): GenerationClarificationResponse {
  const allUserAnswers = turns
    .filter((turn): turn is UserConversationTurn => turn.role === "user")
    .flatMap((turn) => turn.answers ?? []);

  return {
    requiresClarification: true,
    message: lastAgentTurn.message,
    clarifyingQuestions: lastAgentTurn.questions,
    missing: [],
    defaults: { tone: "", format: "" },
    context: { answers: allUserAnswers, turn: 0, maxTurns: 3 }
  };
}

export type WorkspaceController = ReturnType<typeof useWorkspaceController>;

export function useWorkspaceController() {
  const uiStore = useUiStore();
  const session = useSessionStore();
  const source = useSourceStore();
  const editor = useEditorStore();
  const generation = useGenerationStore();
  const review = useReviewStore();

  const {
    activePanel,
    toasts,
    status,
    setPanel,
    setActivePanel,
    setStatus,
    pushToast,
  } = uiStore;

  const {
    agents,
    sessions,
    posts,
    selectedSessionId,
    sessionTitle,
    tone,
    format,
    provider,
    setAgents,
    setSessions,
    setPosts,
    setSelectedSessionId,
    setSessionTitle,
    setTone,
    setFormat,
    setProvider,
  } = session;

  const {
    sources,
    sessionSources,
    repoName,
    repoPath,
    repoUrl,
    repoMonths,
    repoCommitters,
    notionName,
    notionPageId,
    notionToken,
    notionMonths,
    setSources,
    setSessionSources,
    setRepoName,
    setRepoPath,
    setRepoUrl,
    setRepoMonths,
    setRepoCommitters,
    setNotionName,
    setNotionPageId,
    setNotionToken,
    setNotionMonths,
  } = source;

  const {
    generatedPost,
    selectedPostId,
    activeRevisionId,
    editorMode,
    postTitleDraft,
    postBodyDraft,
    postStatusDraft,
    refinedPostBody,
    revisions,
    flashHeading,
    flashCitation,
    genPanelOpen,
    setGeneratedPost,
    setSelectedPostId,
    setActiveRevisionId,
    setEditorMode,
    setPostTitleDraft,
    setPostBodyDraft,
    setPostStatusDraft,
    setRefinedPostBody,
    setRevisions,
    setFlashHeading,
    setFlashCitation,
    setGenPanelOpen,
  } = editor;

  const {
    isGenerating,
    isGeneratingImages,
    autoGenerateImages,
    generateMode,
    userInstruction,
    clarification,
    clarificationAnswers,
    clarificationConversation,
    clarificationConversationByThread,
    activeConversationThreadKey,
    generationStage,
    setIsGenerating,
    setIsGeneratingImages,
    setAutoGenerateImages,
    setGenerateMode,
    setUserInstruction,
    setClarification,
    setClarificationAnswers,
    setClarificationConversation,
    setClarificationConversationByThread,
    setActiveConversationThreadKey,
    setGenerationStage,
  } = generation;

  const { isReviewing, reviewResult, setIsReviewing, setReviewResult } = review;

  const streamAbortRef = useRef<AbortController | null>(null);
  const previousHeadingCountRef = useRef(0);
  const previousCitationCountRef = useRef(0);
  const previousConversationThreadKeyRef = useRef("");
  const generationConversationThreadKeyRef = useRef("");

  const selectedSession = useMemo<SessionSummary | null>(
    () => sessions.find((item) => item.id === selectedSessionId) ?? null,
    [sessions, selectedSessionId]
  );

  const navItems = useMemo<WorkspaceNavItem[]>(() => NAV_ITEMS.slice(), []);

  const appendConversationTurn = useCallback(
    (turn: GenerationConversationTurn): void => {
      const threadKey = generationConversationThreadKeyRef.current || activeConversationThreadKey;
      if (!threadKey) {
        return;
      }

      setClarificationConversationByThread((current) => ({
        ...current,
        [threadKey]: [...(current[threadKey] ?? []), turn]
      }));
    },
    [activeConversationThreadKey, setClarificationConversationByThread]
  );

  const clearConversationForCurrentThread = useCallback((): void => {
    if (!activeConversationThreadKey) {
      return;
    }

    setClarificationConversationByThread((current) => {
      if (!(activeConversationThreadKey in current)) {
        return current;
      }
      return {
        ...current,
        [activeConversationThreadKey]: []
      };
    });
  }, [activeConversationThreadKey, setClarificationConversationByThread]);

  const insertImagesIntoMarkdown = useCallback(
    (body: string, images: Array<{ sectionTitle: string; mimeType: string; base64: string }>): string => {
      let result = body;
      for (const img of images) {
        const escapedTitle = img.sectionTitle.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
        const regex = new RegExp(`(^##\\s+${escapedTitle}.*$)`, "m");
        const dataUri = `data:${img.mimeType};base64,${img.base64}`;
        const imgMarkdown = `\n\n![${img.sectionTitle}](${dataUri})\n`;
        result = result.replace(regex, `$1${imgMarkdown}`);
      }
      return result;
    },
    []
  );

  const generateAndInsertImages = useCallback(
    async (body: string): Promise<string> => {
      setIsGeneratingImages(true);
      setStatus("Generating section images...");
      pushToast("Generating section images...", "info");
      try {
        const resp = await apiRequest<{ images: Array<{ sectionTitle: string; mimeType: string; base64: string }> }>(
          "/generate-blog-images",
          { method: "POST", body: JSON.stringify({ blogBody: body, maxImages: 3 }) }
        );
        if (resp.images.length > 0) {
          const enriched = insertImagesIntoMarkdown(body, resp.images);
          pushToast(`${resp.images.length} images generated`, "success");
          return enriched;
        }
        pushToast("No images generated (check GEMINI_API_KEY)", "info");
        return body;
      } catch (error) {
        pushToast(`Image generation failed: ${error instanceof Error ? error.message : "unknown error"}`, "error");
        return body;
      } finally {
        setIsGeneratingImages(false);
        setStatus("Ready");
      }
    },
    [insertImagesIntoMarkdown, pushToast, setIsGeneratingImages, setStatus]
  );

  const refreshSources = useCallback(async (): Promise<void> => {
    const data = await apiRequest<SourceSummary[]>("/sources");
    setSources(data);
  }, [setSources]);

  const refreshSessions = useCallback(async (): Promise<void> => {
    const data = await apiRequest<SessionSummary[]>("/sessions");
    setSessions(data);
    if (!selectedSessionId && data.length > 0) {
      setSelectedSessionId(data[0].id);
    }
  }, [selectedSessionId, setSelectedSessionId, setSessions]);

  const refreshAgents = useCallback(async (): Promise<void> => {
    try {
      const data = await apiRequest<AgentConfig[]>("/agents");
      setAgents(data);
    } catch {
      // ignore
    }
  }, [setAgents]);

  const refreshSessionDetails = useCallback(
    async (sessionId: string): Promise<void> => {
      const [attachedSources, postList] = await Promise.all([
        apiRequest<SessionSource[]>(`/sessions/${sessionId}/sources`),
        apiRequest<PostSummary[]>(`/sessions/${sessionId}/posts`)
      ]);
      setSessionSources(attachedSources);
      setPosts(postList);

      if (postList.length > 0 && !selectedPostId) {
        setSelectedPostId(postList[0].id);
      }
      if (postList.length === 0) {
        setSelectedPostId("");
        setGeneratedPost(null);
        setPostTitleDraft("");
        setPostBodyDraft("");
        setRefinedPostBody(null);
        setPostStatusDraft("draft");
        setRevisions([]);
        setReviewResult(null);
      }
    },
    [
      selectedPostId,
      setGeneratedPost,
      setPostBodyDraft,
      setPosts,
      setPostStatusDraft,
      setPostTitleDraft,
      setRefinedPostBody,
      setRevisions,
      setReviewResult,
      setSelectedPostId,
      setSessionSources,
    ]
  );

  const loadPost = useCallback(
    async (sessionId: string, postId: string): Promise<void> => {
      const [post, revisionsData] = await Promise.all([
        apiRequest<GeneratedPost>(`/sessions/${sessionId}/posts/${postId}`),
        apiRequest<PostRevision[]>(`/sessions/${sessionId}/posts/${postId}/revisions`)
      ]);
      setGeneratedPost(post);
      setPostTitleDraft(post.title);
      setPostBodyDraft(post.body);
      setRefinedPostBody(null);
      setPostStatusDraft(post.status);
      setSelectedPostId(post.id);
      setActiveRevisionId(null);
      setRevisions(revisionsData);
      setReviewResult(post.reviewResult ?? null);
    },
    [
      setActiveRevisionId,
      setGeneratedPost,
      setPostBodyDraft,
      setPostStatusDraft,
      setPostTitleDraft,
      setRefinedPostBody,
      setRevisions,
      setReviewResult,
      setSelectedPostId,
    ]
  );

  useEffect(() => {
    void (async () => {
      try {
        await Promise.all([refreshAgents(), refreshSources(), refreshSessions()]);
      } catch (error) {
        const httpStatus = error instanceof Error && "httpStatus" in error ? (error as any).httpStatus : undefined;
        uiStore.pushErrorToast(error instanceof Error ? error.message : "Failed to initialize", { httpStatus });
      }
    })();
  }, [refreshAgents, refreshSessions, refreshSources, uiStore]);

  useEffect(() => {
    if (!selectedSessionId) {
      setSessionSources([]);
      setPosts([]);
      setClarification(null);
      setClarificationAnswers([]);
      setClarificationConversation([]);
      setActiveConversationThreadKey("");
      setGenerationStage("");
      previousConversationThreadKeyRef.current = "";
      generationConversationThreadKeyRef.current = "";
      setActiveRevisionId(null);
      return;
    }

    void (async () => {
      try {
        await refreshSessionDetails(selectedSessionId);
      } catch (error) {
        const httpStatus = error instanceof Error && "httpStatus" in error ? (error as any).httpStatus : undefined;
        uiStore.pushErrorToast(error instanceof Error ? error.message : "Failed to refresh session details", { httpStatus });
      }
    })();
  }, [
    refreshSessionDetails,
    selectedSessionId,
    setActiveConversationThreadKey,
    setActiveRevisionId,
    setClarification,
    setClarificationAnswers,
    setClarificationConversation,
    setGenerationStage,
    setPosts,
    setSessionSources,
    setStatus,
  ]);

  useEffect(() => {
    const nextThreadKey = buildConversationThreadKey(
      selectedSessionId,
      selectedPostId || null,
      activeRevisionId,
      generateMode
    );
    setActiveConversationThreadKey(nextThreadKey);
  }, [activeRevisionId, generateMode, selectedPostId, selectedSessionId, setActiveConversationThreadKey]);

  useEffect(() => {
    if (!activeConversationThreadKey) {
      setClarificationConversation([]);
      return;
    }

    const threadChanged = previousConversationThreadKeyRef.current !== activeConversationThreadKey;
    previousConversationThreadKeyRef.current = activeConversationThreadKey;

    if (threadChanged) {
      setClarification(null);
      setClarificationAnswers([]);
    }

    const turns = clarificationConversationByThread[activeConversationThreadKey] ?? [];
    setClarificationConversation(turns);

    if (turns.length > 0) {
      const lastTurn = turns[turns.length - 1];
      if (lastTurn.role === "agent" && lastTurn.questions.length > 0) {
        setClarification((current) => {
          if (current) {
            return current;
          }
          return buildClarificationFromConversation(turns, lastTurn);
        });
      }
    }
  }, [
    activeConversationThreadKey,
    clarificationConversationByThread,
    setClarification,
    setClarificationAnswers,
    setClarificationConversation,
  ]);

  useEffect(() => {
    if (!selectedSessionId || !selectedPostId) {
      return;
    }

    void (async () => {
      try {
        await loadPost(selectedSessionId, selectedPostId);
      } catch (error) {
        const httpStatus = error instanceof Error && "httpStatus" in error ? (error as any).httpStatus : undefined;
        uiStore.pushErrorToast(error instanceof Error ? error.message : "Failed to load post", { httpStatus });
      }
    })();
  }, [loadPost, selectedPostId, selectedSessionId, setStatus]);

  useEffect(() => {
    if (!selectedSession) {
      return;
    }
    setTone(selectedSession.tone ?? "");
    setFormat(selectedSession.format ?? "");
    setProvider(selectedSession.provider ?? "mock");
  }, [selectedSession, setFormat, setProvider, setTone]);

  useEffect(() => {
    return () => {
      if (streamAbortRef.current) {
        streamAbortRef.current.abort();
        streamAbortRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    const headingCount = (postBodyDraft.match(/^#{1,6}\s+/gm) ?? []).length;
    const citationCount = (postBodyDraft.match(/\[C\d+\]/g) ?? []).length;

    if (headingCount > previousHeadingCountRef.current) {
      setFlashHeading(true);
      setTimeout(() => setFlashHeading(false), 900);
    }

    if (citationCount > previousCitationCountRef.current) {
      setFlashCitation(true);
      setTimeout(() => setFlashCitation(false), 900);
    }

    previousHeadingCountRef.current = headingCount;
    previousCitationCountRef.current = citationCount;
  }, [postBodyDraft, setFlashCitation, setFlashHeading]);

  useEffect(() => {
    const extracted = extractTitleFromMarkdown(postBodyDraft);
    if (isGenerating || !extracted) {
      return;
    }
    setPostTitleDraft(extracted);
  }, [isGenerating, postBodyDraft, setPostTitleDraft]);

  useEffect(() => {
    if (typeof window === "undefined") {
      return;
    }

    try {
      const raw = window.localStorage.getItem(CLARIFICATION_CONVERSATION_STORAGE_KEY);
      if (!raw) {
        return;
      }

      const parsed: unknown = JSON.parse(raw);
      if (!isRecord(parsed)) {
        return;
      }

      const normalized: Record<string, GenerationConversationTurn[]> = {};

      for (const [threadKey, turns] of Object.entries(parsed)) {
        if (!Array.isArray(turns)) {
          continue;
        }

        const validTurns = turns
          .map((turn) => normalizeStoredTurn(turn))
          .filter((turn): turn is GenerationConversationTurn => turn !== null);

        if (validTurns.length > 0) {
          normalized[threadKey] = validTurns;
        }
      }

      setClarificationConversationByThread(normalized);
    } catch {
      // ignore malformed local cache
    }
  }, [setClarificationConversationByThread]);

  useEffect(() => {
    if (typeof window === "undefined") {
      return;
    }

    let saveTimer: number | null = null;

    try {
      saveTimer = window.setTimeout(() => {
        window.localStorage.setItem(
          CLARIFICATION_CONVERSATION_STORAGE_KEY,
          JSON.stringify(clarificationConversationByThread)
        );
      }, 500);
    } catch {
      // ignore storage write failures
    }

    return () => {
      if (saveTimer !== null) {
        window.clearTimeout(saveTimer);
      }
    };
  }, [clarificationConversationByThread]);

  const onCreateSession = useCallback(
    async (event: FormEvent<HTMLFormElement>): Promise<void> => {
      event.preventDefault();
      setStatus("Creating session...");
      try {
        const created = await apiRequest<{ id: string; title: string }>("/sessions", {
          method: "POST",
          body: JSON.stringify({ title: sessionTitle })
        });
        await refreshSessions();
        setSelectedSessionId(created.id);
        setPanel("session");
        setStatus("Session created");
        pushToast("Session created", "success", {
          label: "소스 추가",
          onClick: () => setPanel("sources")
        });
      } catch (error) {
        const httpStatus = error instanceof Error && "httpStatus" in error ? (error as any).httpStatus : undefined;
        uiStore.pushErrorToast(error instanceof Error ? error.message : "Failed to create session", { httpStatus });
      }
    },
    [pushToast, refreshSessions, sessionTitle, setPanel, setSelectedSessionId, setStatus, uiStore]
  );

  const onCreateRepoSource = useCallback(
    async (event: FormEvent<HTMLFormElement>): Promise<void> => {
      event.preventDefault();
      setStatus("Creating repo source...");
      try {
        await apiRequest<SourceSummary>("/sources", {
          method: "POST",
          body: JSON.stringify({
            name: repoName,
            type: "repo",
            repoConfig: {
              repoPath: repoPath || undefined,
              repoUrl: repoUrl || undefined,
              sinceMonths: Number.parseInt(repoMonths, 10) || 3,
              committers: repoCommitters
                .split(",")
                .map((item) => item.trim())
                .filter((item) => item.length > 0)
            }
          })
        });
        await refreshSources();
        setStatus("Repo source created");
      } catch (error) {
        const httpStatus = error instanceof Error && "httpStatus" in error ? (error as any).httpStatus : undefined;
        uiStore.pushErrorToast(error instanceof Error ? error.message : "Failed to create repo source", { httpStatus });
      }
    },
    [refreshSources, repoCommitters, repoMonths, repoName, repoPath, repoUrl, setStatus, uiStore]
  );

  const onCreateNotionSource = useCallback(
    async (event: FormEvent<HTMLFormElement>): Promise<void> => {
      event.preventDefault();
      setStatus("Creating notion source...");
      try {
        await apiRequest<SourceSummary>("/sources", {
          method: "POST",
          body: JSON.stringify({
            name: notionName,
            type: "notion",
            notionConfig: {
              pageId: notionPageId,
              token: notionToken,
              sinceMonths: Number.parseInt(notionMonths, 10) || 3
            }
          })
        });
        await refreshSources();
        setStatus("Notion source created");
      } catch (error) {
        const httpStatus = error instanceof Error && "httpStatus" in error ? (error as any).httpStatus : undefined;
        uiStore.pushErrorToast(error instanceof Error ? error.message : "Failed to create notion source", { httpStatus });
      }
    },
    [notionMonths, notionName, notionPageId, notionToken, refreshSources, setStatus, uiStore]
  );

  const onAttachSource = useCallback(
    async (sourceId: string): Promise<void> => {
      if (!selectedSessionId) {
        setStatus("Create or select a session first");
        return;
      }

      setStatus("Attaching source...");
      try {
        await apiRequest<{ ok: true }>(`/sessions/${selectedSessionId}/sources/${sourceId}`, {
          method: "POST",
          body: "{}"
        });
        await refreshSessionDetails(selectedSessionId);
        setStatus("Source attached");
      } catch (error) {
        const httpStatus = error instanceof Error && "httpStatus" in error ? (error as any).httpStatus : undefined;
        uiStore.pushErrorToast(error instanceof Error ? error.message : "Failed to attach source", { httpStatus });
      }
    },
    [refreshSessionDetails, selectedSessionId, setStatus, uiStore]
  );

  const onDetachSource = useCallback(
    async (sourceId: string): Promise<void> => {
      if (!selectedSessionId) {
        return;
      }

      setStatus("Detaching source...");
      try {
        await apiRequest<{ ok: true }>(`/sessions/${selectedSessionId}/sources/${sourceId}`, { method: "DELETE" });
        await refreshSessionDetails(selectedSessionId);
        setStatus("Source removed from session");
      } catch (error) {
        const httpStatus = error instanceof Error && "httpStatus" in error ? (error as any).httpStatus : undefined;
        uiStore.pushErrorToast(error instanceof Error ? error.message : "Failed to detach source", { httpStatus });
      }
    },
    [refreshSessionDetails, selectedSessionId, setStatus, uiStore]
  );

  const onDeleteSource = useCallback(
    async (sourceId: string): Promise<void> => {
      const handleDelete = async (): Promise<void> => {
        setStatus("Deleting source...");
        try {
          await apiRequest<{ ok: true }>(`/sources/${sourceId}`, { method: "DELETE" });
          await refreshSources();
          if (selectedSessionId) {
            await refreshSessionDetails(selectedSessionId);
          }
          setStatus("Source deleted");
        } catch (error) {
          const httpStatus = error instanceof Error && "httpStatus" in error ? (error as any).httpStatus : undefined;
          uiStore.pushErrorToast(error instanceof Error ? error.message : "Failed to delete source", { httpStatus });
        }
      };

      uiStore.showConfirmationDialog({
        title: "Delete Source",
        message: "Are you sure you want to delete this source? This action cannot be undone.",
        confirmLabel: "Delete",
        cancelLabel: "Cancel",
        onConfirm: handleDelete,
      });
    },
    [refreshSessionDetails, refreshSources, selectedSessionId, setStatus, uiStore]
  );

  const onSyncSource = useCallback(
    async (sourceId: string): Promise<void> => {
      if (!selectedSessionId) {
        setStatus("Select a session first");
        return;
      }
      setStatus("Syncing source...");
      try {
        const result = await apiRequest<{ ingested: number }>(`/sessions/${selectedSessionId}/sources/${sourceId}/sync`, {
          method: "POST",
          body: "{}"
        });
        setStatus(`Sync complete — ${result.ingested} items ingested`);
      } catch (error) {
        const httpStatus = error instanceof Error && "httpStatus" in error ? (error as any).httpStatus : undefined;
        uiStore.pushErrorToast(error instanceof Error ? error.message : "Failed to sync source", { httpStatus });
      }
    },
    [selectedSessionId, setStatus, uiStore]
  );

  const onDeleteSession = useCallback(async (): Promise<void> => {
    if (!selectedSessionId) {
      setStatus("Select a session first");
      return;
    }

    const handleDelete = async (): Promise<void> => {
      setStatus("Deleting session...");
      try {
        await apiRequest<{ ok: true }>(`/sessions/${selectedSessionId}`, { method: "DELETE" });
        setSelectedSessionId("");
        setSessionSources([]);
        setPosts([]);
        setGeneratedPost(null);
        setSelectedPostId("");
        await refreshSessions();
        setStatus("Session deleted");
      } catch (error) {
        const httpStatus = error instanceof Error && "httpStatus" in error ? (error as any).httpStatus : undefined;
        uiStore.pushErrorToast(error instanceof Error ? error.message : "Failed to delete session", { httpStatus });
      }
    };

    uiStore.showConfirmationDialog({
      title: "Delete Session",
      message: "Are you sure you want to delete this session? This action cannot be undone.",
      confirmLabel: "Delete",
      cancelLabel: "Cancel",
      onConfirm: handleDelete,
    });
  }, [
    refreshSessions,
    selectedSessionId,
    setGeneratedPost,
    setPosts,
    setSelectedPostId,
    setSelectedSessionId,
    setSessionSources,
    setStatus,
    uiStore,
  ]);

  const onUpdateConfig = useCallback(async (): Promise<void> => {
    if (!selectedSessionId) {
      setStatus("Create or select a session first");
      return;
    }

    setStatus("Updating generation config...");
    try {
      await apiRequest<{ ok: true }>(`/sessions/${selectedSessionId}/config`, {
        method: "PATCH",
        body: JSON.stringify({ tone: tone || undefined, format: format || undefined, provider })
      });
      await refreshSessions();
      setStatus("Generation config updated");
    } catch (error) {
      const httpStatus = error instanceof Error && "httpStatus" in error ? (error as any).httpStatus : undefined;
      uiStore.pushErrorToast(error instanceof Error ? error.message : "Failed to update session config", { httpStatus });
    }
  }, [format, provider, refreshSessions, selectedSessionId, setStatus, tone, uiStore]);

  const isGenerationClarificationResponse = useCallback(
    (response: GeneratedPost | GenerationClarificationResponse): response is GenerationClarificationResponse => {
      return "requiresClarification" in response && response.requiresClarification;
    },
    []
  );

  const normalizeClarificationAnswers = useCallback((answers: GenerationClarificationAnswer[]) => {
    const byQuestionId = new Map<string, GenerationClarificationAnswer>();

    for (const answer of answers) {
      const questionId = answer.questionId.trim();
      const question = answer.question.trim();

      if (!questionId || !question) {
        continue;
      }

      byQuestionId.set(questionId, {
        questionId,
        question,
        answer: answer.answer
      });
    }

    return Array.from(byQuestionId.values());
  }, []);

  const onClarificationAnswerChange = useCallback(
    (questionId: string, question: string, answer: string) => {
      setClarificationAnswers((prev) =>
        normalizeClarificationAnswers([
          ...prev,
          {
            questionId,
            question,
            answer
          }
        ])
      );
    },
    [normalizeClarificationAnswers, setClarificationAnswers]
  );

  const buildRetryClarificationContext = useCallback(
    (clarificationDraftAnswers?: GenerationClarificationAnswer[]): GenerationClarificationContext | undefined => {
      if (!clarification?.context) {
        return undefined;
      }

      const activeAnswers = normalizeClarificationAnswers(clarificationDraftAnswers ?? clarificationAnswers).filter(
        (answer) => answer.answer.trim().length > 0
      );

      return {
        ...clarification.context,
        answers: activeAnswers
      };
    },
    [clarification?.context, clarificationAnswers, normalizeClarificationAnswers]
  );

  const applyClarification = useCallback(
    (response: GenerationClarificationResponse) => {
      if (response.missing.some((item) => item.field === "tone") && tone.trim().length === 0) {
        setTone(response.defaults.tone);
      }

      if (response.missing.some((item) => item.field === "format") && format.trim().length === 0) {
        setFormat(response.defaults.format);
      }

      setClarification(response);
      setClarificationAnswers(normalizeClarificationAnswers(response.context?.answers ?? []));
      appendConversationTurn({
        id: `${Date.now()}-${Math.random().toString(16).slice(2)}`,
        role: "agent",
        message: response.message,
        questions: response.clarifyingQuestions ?? []
      });
      setStatus(response.message);
      setGenerationStage("");
      pushToast(response.message, "info");
      setIsGenerating(false);
    },
    [
      appendConversationTurn,
      format,
      normalizeClarificationAnswers,
      pushToast,
      setClarification,
      setClarificationAnswers,
      setFormat,
      setGenerationStage,
      setIsGenerating,
      setStatus,
      setTone,
      tone,
    ]
  );

  const clearClarification = useCallback(() => {
    setClarification(null);
    setClarificationAnswers([]);
    setClarificationConversation([]);
    clearConversationForCurrentThread();
  }, [clearConversationForCurrentThread, setClarification, setClarificationAnswers, setClarificationConversation]);

  const onGenerate = useCallback(
    async (skipPreflight = false, clarificationContext?: GenerationClarificationContext): Promise<void> => {
      if (!selectedSessionId) {
        setStatus("Create or select a session first");
        pushToast("Create or select a session first", "error");
        return;
      }

      if (streamAbortRef.current) {
        streamAbortRef.current.abort();
        streamAbortRef.current = null;
      }

      const fallbackThreadKey = buildConversationThreadKey(
        selectedSessionId,
        selectedPostId || null,
        activeRevisionId,
        generateMode
      );
      generationConversationThreadKeyRef.current = activeConversationThreadKey || fallbackThreadKey;

      setPanel("editor");
      setIsGenerating(true);
      setGenerationStage("");
      if (!clarificationContext) {
        setClarification(null);
        setClarificationAnswers([]);
      }
      setStatus("Generating blog post...");
      pushToast("Generation started", "info");

      const requestBody = {
        provider,
        tone: tone || undefined,
        format: format || undefined,
        userInstruction: userInstruction || undefined,
        refinePostId: generateMode === "refine" && selectedPostId ? selectedPostId : undefined,
        generateImage: autoGenerateImages,
        skipPreflight,
        clarificationContext
      };

      const abortController = new AbortController();
      streamAbortRef.current = abortController;

      try {
        const response = await fetch(`${API_BASE}/sessions/${selectedSessionId}/generate/stream`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(requestBody),
          signal: abortController.signal
        });

        if (!response.ok || !response.body) {
          const errorText = await response.text().catch(() => "Unknown error");
          throw new Error(errorText || `HTTP ${response.status}`);
        }

        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        let buffer = "";
        let completed = false;
        let receivedChunk = false;

        while (!completed) {
          const { done, value } = await reader.read();
          if (done) {
            break;
          }

          buffer += decoder.decode(value, { stream: true });

          const lines = buffer.split("\n");
          buffer = lines.pop() ?? "";

          for (const line of lines) {
            const trimmed = line.trim();
            if (!trimmed.startsWith("data: ")) {
              continue;
            }

            const jsonStr = trimmed.slice(6);
            if (!jsonStr) {
              continue;
            }

            try {
              const payload = JSON.parse(jsonStr) as
                | { type: "status"; stage?: string; message: string }
                | { type: "chunk"; chunk: string }
                | { type: "complete"; post: GeneratedPost | GenerationClarificationResponse }
                | { type: "error"; message: string };

              if (payload.type === "status") {
                setStatus(payload.message);
                if (payload.stage) {
                  setGenerationStage(payload.stage);
                }
              } else if (payload.type === "chunk") {
                if (!receivedChunk) {
                  receivedChunk = true;
                  if (generateMode === "refine") {
                    setRefinedPostBody(payload.chunk);
                  } else {
                    setGeneratedPost(null);
                    setSelectedPostId("");
                    setActiveRevisionId(null);
                    setPostStatusDraft("draft");
                    setPostTitleDraft(selectedSession?.title ?? "Streaming Draft");
                    setPostBodyDraft(payload.chunk);
                  }
                } else if (generateMode === "refine") {
                  setRefinedPostBody((current) => `${current ?? ""}${payload.chunk}`);
                } else {
                  setPostBodyDraft((current) => `${current}${payload.chunk}`);
                }
              } else if (payload.type === "complete") {
                completed = true;
                setGenerationStage("");
                const post = payload.post;

                if (isGenerationClarificationResponse(post)) {
                  applyClarification(post);
                } else if (generateMode === "refine") {
                  setStatus("Refinement generated");
                  pushToast("Refinement generated. Please review and apply.", "success");
                } else {
                  setClarification(null);
                  setClarificationAnswers([]);
                  setGeneratedPost(post);
                  setSelectedPostId(post.id);
                  setActiveRevisionId(null);
                  setPostTitleDraft(post.title);
                  setPostBodyDraft(post.body);
                  setPostStatusDraft(post.status);

                  const sourceThreadKey = generationConversationThreadKeyRef.current;
                  const targetThreadKey = buildConversationThreadKey(selectedSessionId, post.id, null, "refine");
                  generationConversationThreadKeyRef.current = targetThreadKey;
                  if (sourceThreadKey && sourceThreadKey !== targetThreadKey) {
                    setClarificationConversationByThread((current) => {
                      const sourceTurns = current[sourceThreadKey] ?? [];
                      if (sourceTurns.length === 0) {
                        return current;
                      }
                      const targetTurns = current[targetThreadKey] ?? [];
                      return {
                        ...current,
                        [targetThreadKey]: mergeConversationTurns(targetTurns, sourceTurns)
                      };
                    });
                  }

                  setStatus("Blog post generated");
                  pushToast("Blog post generated", "success");
                  void refreshSessionDetails(selectedSessionId);
                  if (autoGenerateImages) {
                    void (async () => {
                      const enriched = await generateAndInsertImages(post.body);
                      setPostBodyDraft(enriched);
                    })();
                  }
                }
              } else if (payload.type === "error") {
                completed = true;
                setStatus(payload.message);
                setGenerationStage(payload.message);
                pushToast(payload.message, "error");
              }
            } catch {
              // malformed SSE line, skip
            }
          }
        }
      } catch (error) {
        if (abortController.signal.aborted) {
          return;
        }
        const message = error instanceof Error ? error.message : "Failed to generate";
        setStatus(message);
        setGenerationStage(message);
        pushToast(message, "error");
      } finally {
        streamAbortRef.current = null;
        setIsGenerating(false);
      }
    },
    [
      activeConversationThreadKey,
      activeRevisionId,
      applyClarification,
      autoGenerateImages,
      format,
      generateAndInsertImages,
      generateMode,
      isGenerationClarificationResponse,
      provider,
      pushToast,
      refreshSessionDetails,
      selectedPostId,
      selectedSession?.title,
      selectedSessionId,
      setActiveRevisionId,
      setClarification,
      setClarificationAnswers,
      setClarificationConversationByThread,
      setGeneratedPost,
      setGenerationStage,
      setIsGenerating,
      setPanel,
      setPostBodyDraft,
      setPostStatusDraft,
      setPostTitleDraft,
      setRefinedPostBody,
      setSelectedPostId,
      setStatus,
      tone,
      userInstruction,
    ]
  );

  const retryAfterClarification = useCallback(
    async (clarificationDraftAnswers?: GenerationClarificationAnswer[], forceSkip = false): Promise<void> => {
      const submittedAnswers = normalizeClarificationAnswers(clarificationDraftAnswers ?? clarificationAnswers);
      if (submittedAnswers.length > 0 && !forceSkip) {
        appendConversationTurn({
          id: `${Date.now()}-${Math.random().toString(16).slice(2)}`,
          role: "user",
          answers: submittedAnswers
        });
      }

      const context = buildRetryClarificationContext(submittedAnswers);
      await onGenerate(forceSkip, context);
    },
    [
      appendConversationTurn,
      buildRetryClarificationContext,
      clarificationAnswers,
      normalizeClarificationAnswers,
      onGenerate,
    ]
  );

  const onSavePost = useCallback(async (): Promise<void> => {
    if (!selectedSessionId || !selectedPostId) {
      setStatus("Select a post first");
      return;
    }

    setStatus("Saving markdown draft...");
    try {
      const updated = await apiRequest<GeneratedPost>(`/sessions/${selectedSessionId}/posts/${selectedPostId}`, {
        method: "PATCH",
        body: JSON.stringify({ title: postTitleDraft, body: postBodyDraft, status: postStatusDraft })
      });
      setGeneratedPost(updated);
      await refreshSessionDetails(selectedSessionId);
      await loadPost(selectedSessionId, selectedPostId);
      setPanel("editor");
      setStatus("Draft saved");
      pushToast("Draft saved", "success", {
        label: "에디터로",
        onClick: () => setPanel("editor")
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : "Failed to save post";
      setStatus(message);
      pushToast(message, "error");
    }
  }, [
    loadPost,
    postBodyDraft,
    postStatusDraft,
    postTitleDraft,
    pushToast,
    refreshSessionDetails,
    selectedPostId,
    selectedSessionId,
    setGeneratedPost,
    setPanel,
    setStatus,
  ]);

  const onReviewPost = useCallback(async (): Promise<void> => {
    if (!selectedSessionId || !selectedPostId) {
      pushToast("Select a post first to review", "error");
      return;
    }

    setIsReviewing(true);
    setStatus("Reviewing your post...");
    pushToast("Started post review", "info");

    try {
      const result = await apiRequest<BlogReviewResult>(`/sessions/${selectedSessionId}/generate/${selectedPostId}/review`, {
        method: "POST"
      });

      setReviewResult(result);
      setStatus("Post review completed");
      pushToast("Review completed", "success");
    } catch (error) {
      const message = error instanceof Error ? error.message : "Failed to review post";
      setStatus(message);
      pushToast(message, "error");
    } finally {
      setIsReviewing(false);
    }
  }, [pushToast, selectedPostId, selectedSessionId, setIsReviewing, setReviewResult, setStatus]);

  const onApplySuggestion = useCallback(
    (suggestionIndex: number): void => {
      if (!reviewResult) {
        return;
      }
      const suggestion = reviewResult.suggestions[suggestionIndex];
      if (!suggestion) {
        return;
      }

      const newDraft = postBodyDraft.replace(suggestion.originalText, suggestion.suggestedText);

      if (newDraft === postBodyDraft) {
        pushToast("Could not find the exact original text. The text may have already been changed.", "error");
        return;
      }

      setPostBodyDraft(newDraft);
      pushToast("Suggestion applied to original text", "success");
    },
    [postBodyDraft, pushToast, reviewResult, setPostBodyDraft]
  );

  const onExportMarkdown = (): void => {
    if (!postBodyDraft) {
      pushToast("No content to export", "error");
      return;
    }

    const title = postTitleDraft || "untitled";
    const fileName = buildMarkdownFileName(title);
    const blob = new Blob([postBodyDraft], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = fileName;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    pushToast(`Exported: ${fileName}`, "success");
  };

  const onLoadRevision = useCallback(
    async (revisionId: string): Promise<void> => {
      if (!selectedSessionId || !selectedPostId) {
        setStatus("Select a post first");
        return;
      }

      setStatus("Loading revision into editor...");
      try {
        const revision = await apiRequest<PostRevisionDetail>(
          `/sessions/${selectedSessionId}/posts/${selectedPostId}/revisions/${revisionId}`
        );
        setPostTitleDraft(revision.title);
        setPostBodyDraft(revision.body);
        setPostStatusDraft(revision.status);
        setActiveRevisionId(revision.id);
        setPanel("editor");
        setStatus(`Loaded revision v${revision.version}. Save to apply rollback.`);
        pushToast(`Loaded revision v${revision.version}`, "info");
      } catch (error) {
        setStatus(error instanceof Error ? error.message : "Failed to load revision");
      }
    },
    [
      selectedPostId,
      selectedSessionId,
      pushToast,
      setActiveRevisionId,
      setPanel,
      setPostBodyDraft,
      setPostStatusDraft,
      setPostTitleDraft,
      setStatus,
    ]
  );

  const selectPost = useCallback(
    (postId: string) => {
      setActiveRevisionId(null);
      setSelectedPostId(postId);
      setPanel("editor");
    },
    [setActiveRevisionId, setPanel, setSelectedPostId]
  );

  const onFormatSourceDisplay = useCallback((item: SourceSummary): string => {
    return formatSourceDisplayValue(item);
  }, []);

  return {
    agents,
    sources,
    sessions,
    selectedSessionId,
    sessionSources,
    posts,
    generatedPost,
    selectedPostId,
    editorMode,
    activePanel,
    isGenerating,
    isGeneratingImages,
    autoGenerateImages,
    isReviewing,
    reviewResult,
    flashHeading,
    flashCitation,
    postTitleDraft,
    postBodyDraft,
    refinedPostBody,
    postStatusDraft,
    revisions,
    toasts,
    sessionTitle,
    tone,
    format,
    provider,
    userInstruction,
    generateMode,
    repoName,
    repoPath,
    repoUrl,
    repoMonths,
    repoCommitters,
    notionName,
    notionPageId,
    notionToken,
    notionMonths,
    status,
    genPanelOpen,
    clarification,
    clarificationAnswers,
    clarificationConversation,
    generationStage,
    navItems,
    selectedSession,
    PERIOD_OPTIONS,

    pushToast,
    setPanel,
    setEditorMode,
    setActivePanel,
    setAutoGenerateImages,
    setSessionTitle,
    setTone,
    setFormat,
    setProvider,
    setUserInstruction,
    setGenerateMode,
    setPostStatusDraft,
    setPostTitleDraft,
    setPostBodyDraft,
    setRefinedPostBody,
    setGeneratedPost,
    setGenPanelOpen,
    setSelectedSessionId,
    setRepoName,
    setRepoPath,
    setRepoUrl,
    setRepoMonths,
    setRepoCommitters,
    setNotionName,
    setNotionPageId,
    setNotionToken,
    setNotionMonths,

    onCreateSession,
    onCreateRepoSource,
    onCreateNotionSource,
    onAttachSource,
    onDetachSource,
    onDeleteSource,
    onSyncSource,
    onDeleteSession,
    onUpdateConfig,
    onGenerate,
    onRetryAfterClarification: retryAfterClarification,
    onClarificationAnswerChange,
    onClearClarification: clearClarification,
    onReviewPost,
    onApplySuggestion,
    setReviewResult,
    onSavePost,
    onExportMarkdown,
    onLoadRevision,
    selectPost,
    onFormatSourceDisplay
  };
}
