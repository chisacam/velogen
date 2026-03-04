import { BadRequestException, Injectable, NotFoundException } from "@nestjs/common";
import { randomUUID } from "node:crypto";
import type { AgentProvider, CreateSessionDto, GenerationClarificationContext, UpdateSessionConfigDto } from "@velogen/shared";
import { DatabaseService } from "../database/database.service";
import { GenerationService } from "../generation/generation.service";
import { ContentIngestionService } from "../sync/content-ingestion.service";

interface SessionRow {
  id: string;
  title: string;
  tone: string | null;
  format: string | null;
  provider: AgentProvider;
  created_at: string;
  updated_at: string;
}

interface SourcePreviewRow {
  sourceId: string;
  name: string;
  type: string;
}

interface SourcePreviewCountRow {
  count: number;
}

interface SourcePreviewDateRow {
  fromDate: string | null;
  toDate: string | null;
}

interface SourcePreviewCommitRow {
  title: string;
}

export interface UpdatePostPayload {
  title?: string;
  body?: string;
  status?: "draft" | "published";
}

@Injectable()
export class SessionsService {
  constructor(
    private readonly databaseService: DatabaseService,
    private readonly generationService: GenerationService,
    private readonly ingestionService: ContentIngestionService
  ) { }

  createSession(payload: CreateSessionDto): { id: string; title: string; createdAt: string } {
    const now = new Date().toISOString();
    const id = randomUUID();

    this.databaseService.connection
      .prepare("INSERT INTO sessions (id, title, provider, created_at, updated_at) VALUES (?, ?, ?, ?, ?)")
      .run(id, payload.title, "mock", now, now);

    return { id, title: payload.title, createdAt: now };
  }

  listSessions(): Array<{
    id: string;
    title: string;
    tone: string | null;
    format: string | null;
    provider: AgentProvider;
    updatedAt: string;
    postCount: number;
    lastGeneratedAt: string | null;
  }> {
    const rows = this.databaseService.connection
      .prepare(`
        SELECT
          s.id,
          s.title,
          s.tone,
          s.format,
          s.provider,
          s.updated_at,
          COUNT(p.id) as post_count,
          MAX(p.created_at) as last_generated_at
        FROM sessions s
        LEFT JOIN blog_posts p ON p.session_id = s.id
        GROUP BY s.id, s.title, s.tone, s.format, s.provider, s.updated_at
        ORDER BY s.updated_at DESC
      `)
      .all() as Array<
      Pick<SessionRow, "id" | "title" | "tone" | "format" | "provider" | "updated_at"> & {
        post_count: number;
        last_generated_at: string | null;
      }
    >;

    return rows.map((row) => ({
      id: row.id,
      title: row.title,
      tone: row.tone,
      format: row.format,
      provider: row.provider,
      updatedAt: row.updated_at,
      postCount: row.post_count,
      lastGeneratedAt: row.last_generated_at
    }));
  }

  updateSessionConfig(sessionId: string, payload: UpdateSessionConfigDto): { ok: true } {
    const now = new Date().toISOString();
    const result = this.databaseService.connection
      .prepare("UPDATE sessions SET tone = ?, format = ?, provider = COALESCE(?, provider), updated_at = ? WHERE id = ?")
      .run(payload.tone ?? null, payload.format ?? null, payload.provider ?? null, now, sessionId);

    if (result.changes === 0) {
      throw new NotFoundException(`Session not found: ${sessionId}`);
    }

    return { ok: true };
  }

  addSource(sessionId: string, sourceId: string): { ok: true } {
    this.assertSessionExists(sessionId);
    this.assertSourceExists(sourceId);
    const now = new Date().toISOString();
    this.databaseService.connection
      .prepare("INSERT OR IGNORE INTO session_sources (session_id, source_id, created_at) VALUES (?, ?, ?)")
      .run(sessionId, sourceId, now);
    return { ok: true };
  }

  removeSource(sessionId: string, sourceId: string): { ok: true } {
    this.assertSessionExists(sessionId);
    this.databaseService.connection
      .prepare("DELETE FROM session_sources WHERE session_id = ? AND source_id = ?")
      .run(sessionId, sourceId);
    return { ok: true };
  }

  listSessionSources(sessionId: string): Array<{ sourceId: string; name: string; type: string }> {
    this.assertSessionExists(sessionId);
    return this.databaseService.connection
      .prepare(
        "SELECT s.id as sourceId, s.name as name, s.type as type FROM session_sources ss JOIN sources s ON s.id = ss.source_id WHERE ss.session_id = ? ORDER BY ss.created_at DESC"
      )
      .all(sessionId) as Array<{ sourceId: string; name: string; type: string }>;
  }

  getSourcesPreview(sessionId: string): Array<{
    sourceId: string;
    name: string;
    type: string;
    itemCount: number;
    dateRange: { from: string | null; to: string | null };
    recentCommits: string[];
  }> {
    this.assertSessionExists(sessionId);

    const attachedSources = this.databaseService.connection
      .prepare(
        "SELECT s.id as sourceId, s.name, s.type FROM session_sources ss JOIN sources s ON s.id = ss.source_id WHERE ss.session_id = ?"
      )
      .all(sessionId) as SourcePreviewRow[];

    return attachedSources.map((source) => {
      const countRow = this.databaseService.connection
        .prepare("SELECT COUNT(*) as count FROM content_items WHERE source_id = ?")
        .get(source.sourceId) as SourcePreviewCountRow;

      const dateRow = this.databaseService.connection
        .prepare("SELECT MIN(occurred_at) as fromDate, MAX(occurred_at) as toDate FROM content_items WHERE source_id = ?")
        .get(source.sourceId) as SourcePreviewDateRow;

      const recentCommits = (
        this.databaseService.connection
          .prepare(
            "SELECT title FROM content_items WHERE source_id = ? AND kind = 'commit' ORDER BY occurred_at DESC LIMIT 5"
          )
          .all(source.sourceId) as SourcePreviewCommitRow[]
      ).map((row) => row.title);

      return {
        sourceId: source.sourceId,
        name: source.name,
        type: source.type,
        itemCount: countRow.count,
        dateRange: {
          from: dateRow.fromDate,
          to: dateRow.toDate
        },
        recentCommits
      };
    });
  }

  async generate(
    sessionId: string,
    provider: AgentProvider,
    tone?: string,
    format?: string,
    userInstruction?: string,
    refinePostId?: string,
    generateImage?: boolean,
    skipPreflight?: boolean,
    clarificationContext?: GenerationClarificationContext
  ) {
    this.assertSessionExists(sessionId);
    const sourceCountRow = this.databaseService.connection
      .prepare("SELECT COUNT(*) as count FROM session_sources WHERE session_id = ?")
      .get(sessionId) as { count: number };
    if (sourceCountRow.count === 0) {
      throw new BadRequestException("At least one source must be attached before generation");
    }

    let refinePostBody: string | undefined;
    if (refinePostId) {
      const postRow = this.databaseService.connection
        .prepare("SELECT body FROM blog_posts WHERE id = ? AND session_id = ?")
        .get(refinePostId, sessionId) as { body: string } | undefined;
      refinePostBody = postRow?.body;
    }

    return this.generationService.generateFromSession(
      sessionId,
      provider,
      tone,
      format,
      userInstruction,
      refinePostBody,
      refinePostId,
      generateImage,
      skipPreflight,
      clarificationContext
    );
  }

  async generateStream(
    sessionId: string,
    provider: AgentProvider,
    tone: string | undefined,
    format: string | undefined,
    onChunk: (chunk: string) => void,
    onStatus?: (stage: string, message: string) => void,
    userInstruction?: string,
    refinePostId?: string,
    generateImage?: boolean,
    skipPreflight?: boolean,
    clarificationContext?: GenerationClarificationContext
  ) {
    this.assertSessionExists(sessionId);
    const sourceCountRow = this.databaseService.connection
      .prepare("SELECT COUNT(*) as count FROM session_sources WHERE session_id = ?")
      .get(sessionId) as { count: number };
    if (sourceCountRow.count === 0) {
      throw new BadRequestException("At least one source must be attached before generation");
    }

    let refinePostBody: string | undefined;
    if (refinePostId) {
      const postRow = this.databaseService.connection
        .prepare("SELECT body FROM blog_posts WHERE id = ? AND session_id = ?")
        .get(refinePostId, sessionId) as { body: string } | undefined;
      refinePostBody = postRow?.body;
    }

    return this.generationService.generateFromSessionStream(
      sessionId,
      provider,
      tone,
      format,
      onChunk,
      onStatus,
      userInstruction,
      refinePostBody,
      refinePostId,
      generateImage,
      skipPreflight,
      clarificationContext
    );
  }

  async syncSource(sessionId: string, sourceId: string): Promise<{ ingested: number }> {
    this.assertSessionExists(sessionId);
    this.assertSourceAttached(sessionId, sourceId);
    const ingested = await this.ingestionService.ingestSource(sourceId);
    return { ingested };
  }

  listPosts(sessionId: string): Array<{
    id: string;
    title: string;
    provider: string;
    status: "draft" | "published";
    createdAt: string;
    updatedAt: string;
    promptPreview?: string;
  }> {
    this.assertSessionExists(sessionId);
    const rows = this.databaseService.connection
      .prepare(
        "SELECT id, title, provider, status, created_at as createdAt, updated_at as updatedAt, prompt_preview_json as promptPreviewJson FROM blog_posts WHERE session_id = ? ORDER BY updated_at DESC"
      )
      .all(sessionId) as Array<{
      id: string;
      title: string;
      provider: string;
      status: "draft" | "published";
      createdAt: string;
      updatedAt: string;
      promptPreviewJson: string | null;
    }>;

    return rows.map((row) => {
      const promptPreview = this.parsePromptPreview(row.promptPreviewJson);
      return {
        id: row.id,
        title: row.title,
        provider: row.provider,
        status: row.status,
        createdAt: row.createdAt,
        updatedAt: row.updatedAt,
        ...(promptPreview ? { promptPreview } : {})
      };
    });
  }

  getPost(sessionId: string, postId: string) {
    this.assertSessionExists(sessionId);
    const row = this.databaseService.connection
      .prepare(
        "SELECT id, title, body, provider, status, created_at as createdAt, updated_at as updatedAt, generation_meta_json as generationMetaJson, review_result_json as reviewResultJson, prompt_preview_json as promptPreviewJson FROM blog_posts WHERE session_id = ? AND id = ?"
      )
      .get(sessionId, postId) as
      | {
        id: string;
        title: string;
        body: string;
        provider: string;
        status: string;
        createdAt: string;
        updatedAt: string;
        generationMetaJson: string | null;
        reviewResultJson: string | null;
        promptPreviewJson: string | null;
      }
      | undefined;

    if (!row) {
      throw new NotFoundException(`Post not found: ${postId}`);
    }

    const { generationMetaJson, reviewResultJson, promptPreviewJson, ...rest } = row;
    const promptPreview = this.parsePromptPreview(promptPreviewJson);
    return {
      ...rest,
      generationMeta: generationMetaJson
        ? (JSON.parse(generationMetaJson) as Record<string, unknown>)
        : undefined,
      reviewResult: reviewResultJson
        ? (JSON.parse(reviewResultJson) as Record<string, unknown>)
        : undefined,
      promptPreview
    };
  }

  updatePost(
    sessionId: string,
    postId: string,
    payload: UpdatePostPayload
  ): { id: string; title: string; body: string; provider: string; status: string; createdAt: string; updatedAt: string } {
    this.assertSessionExists(sessionId);
    const current = this.getPost(sessionId, postId);
    const nextTitle = payload.title ?? current.title;
    const nextBody = payload.body ?? current.body;
    const nextStatus = payload.status ?? (current.status as "draft" | "published");

    if (nextBody.trim().length === 0) {
      throw new BadRequestException("Post body cannot be empty");
    }

    const now = new Date().toISOString();
    this.databaseService.connection
      .prepare("UPDATE blog_posts SET title = ?, body = ?, status = ?, updated_at = ? WHERE id = ? AND session_id = ?")
      .run(nextTitle, nextBody, nextStatus, now, postId, sessionId);

    const versionRow = this.databaseService.connection
      .prepare("SELECT COALESCE(MAX(version), 0) as maxVersion FROM blog_post_revisions WHERE post_id = ?")
      .get(postId) as { maxVersion: number };
    const nextVersion = versionRow.maxVersion + 1;
    this.databaseService.connection
      .prepare(
        "INSERT INTO blog_post_revisions (id, post_id, version, title, body, status, source, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)"
      )
      .run(randomUUID(), postId, nextVersion, nextTitle, nextBody, nextStatus, "manual-edit", now);

    return this.getPost(sessionId, postId);
  }

  listPostRevisions(
    sessionId: string,
    postId: string
  ): Array<{ id: string; version: number; title: string; status: string; source: string; createdAt: string }> {
    this.assertSessionExists(sessionId);
    this.getPost(sessionId, postId);

    return this.databaseService.connection
      .prepare(
        "SELECT id, version, title, status, source, created_at as createdAt FROM blog_post_revisions WHERE post_id = ? ORDER BY version DESC"
      )
      .all(postId) as Array<{ id: string; version: number; title: string; status: string; source: string; createdAt: string }>;
  }

  getPostRevision(
    sessionId: string,
    postId: string,
    revisionId: string
  ): { id: string; version: number; title: string; body: string; status: string; source: string; createdAt: string } {
    this.assertSessionExists(sessionId);
    this.getPost(sessionId, postId);

    const row = this.databaseService.connection
      .prepare(
        "SELECT id, version, title, body, status, source, created_at as createdAt FROM blog_post_revisions WHERE post_id = ? AND id = ?"
      )
      .get(postId, revisionId) as
      | { id: string; version: number; title: string; body: string; status: string; source: string; createdAt: string }
      | undefined;

    if (!row) {
      throw new NotFoundException(`Revision not found: ${revisionId}`);
    }

    return row;
  }

  deleteSession(sessionId: string): { ok: true } {
    this.assertSessionExists(sessionId);
    this.databaseService.connection
      .prepare("DELETE FROM sessions WHERE id = ?")
      .run(sessionId);
    return { ok: true };
  }

  private parsePromptPreview(raw: string | null): string | undefined {
    if (!raw) {
      return undefined;
    }

    try {
      const parsed: unknown = JSON.parse(raw);
      return typeof parsed === "string" ? parsed : undefined;
    } catch {
      return undefined;
    }
  }

  private assertSessionExists(sessionId: string): void {
    const row = this.databaseService.connection
      .prepare("SELECT id FROM sessions WHERE id = ?")
      .get(sessionId) as { id: string } | undefined;

    if (!row) {
      throw new NotFoundException(`Session not found: ${sessionId}`);
    }
  }

  private assertSourceExists(sourceId: string): void {
    const row = this.databaseService.connection
      .prepare("SELECT id FROM sources WHERE id = ?")
      .get(sourceId) as { id: string } | undefined;

    if (!row) {
      throw new NotFoundException(`Source not found: ${sourceId}`);
    }
  }

  private assertSourceAttached(sessionId: string, sourceId: string): void {
    const row = this.databaseService.connection
      .prepare("SELECT source_id FROM session_sources WHERE session_id = ? AND source_id = ?")
      .get(sessionId, sourceId) as { source_id: string } | undefined;

    if (!row) {
      throw new NotFoundException(`Source ${sourceId} is not attached to session ${sessionId}`);
    }
  }
}
