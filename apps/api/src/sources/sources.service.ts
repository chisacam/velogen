import { createCipheriv, createDecipheriv, randomBytes, randomUUID } from "node:crypto";
import { BadRequestException, Injectable, NotFoundException } from "@nestjs/common";
import type { CreateSourceDto, NotionSourceConfig, RepoSourceConfig, SourceSummary } from "@velogen/shared";
import { DatabaseService } from "../database/database.service";

interface SourceRow {
  id: string;
  name: string;
  type: "repo" | "notion";
  config_json: string;
  active: number;
  created_at: string;
  updated_at: string;
}

@Injectable()
export class SourcesService {
  private readonly ENCRYPTION_KEY: Buffer | null;
  private readonly IV_LENGTH = 16;

  constructor(private readonly databaseService: DatabaseService) {
    const encryptionKey = process.env.NOTION_TOKEN_ENCRYPTION_KEY;
    if (encryptionKey) {
      if (Buffer.byteLength(encryptionKey) < 16) {
        throw new Error("NOTION_TOKEN_ENCRYPTION_KEY must be at least 16 characters");
      }
      this.ENCRYPTION_KEY = Buffer.from(encryptionKey.slice(0, 32).padEnd(32, "0").slice(0, 32), "utf8");
    } else {
      this.ENCRYPTION_KEY = null;
    }
  }

  private encryptToken(token: string): string {
    if (!this.ENCRYPTION_KEY) {
      throw new Error("NOTION_TOKEN_ENCRYPTION_KEY is required to store a Notion token");
    }
    const iv = randomBytes(this.IV_LENGTH);
    const cipher = createCipheriv("aes-256-cbc", this.ENCRYPTION_KEY, iv);
    const encrypted = Buffer.concat([cipher.update(token, "utf8"), cipher.final()]);
    return `${iv.toString("hex")}:${encrypted.toString("hex")}`;
  }

  private decryptToken(encryptedToken: string): string {
    if (!this.ENCRYPTION_KEY) {
      throw new Error("NOTION_TOKEN_ENCRYPTION_KEY is required to decrypt a Notion token");
    }
    const [ivHex, encryptedHex] = encryptedToken.split(":");
    const iv = Buffer.from(ivHex, "hex");
    const encrypted = Buffer.from(encryptedHex, "hex");
    const decipher = createDecipheriv("aes-256-cbc", this.ENCRYPTION_KEY, iv);
    return Buffer.concat([decipher.update(encrypted), decipher.final()]).toString("utf8");
  }

  listSources(): SourceSummary[] {
    const rows = this.databaseService.connection
      .prepare("SELECT id, name, type, active, config_json, created_at FROM sources ORDER BY created_at DESC")
      .all() as Array<Pick<SourceRow, "id" | "name" | "type" | "active" | "config_json" | "created_at">>;

    return rows.map((row) => {
      const config = JSON.parse(row.config_json) as RepoSourceConfig | NotionSourceConfig;
      if (row.type === "notion") {
        const notionConfig = config as NotionSourceConfig;
        try {
          notionConfig.token = this.decryptToken(notionConfig.token);
        } catch {
          // If decryption fails, return empty token
          notionConfig.token = "";
        }
      }
      return {
        id: row.id,
        name: row.name,
        type: row.type,
        active: row.active === 1,
        createdAt: row.created_at,
        config
      };
    });
  }

  getSourceById(sourceId: string): SourceRow {
    const row = this.databaseService.connection
      .prepare("SELECT * FROM sources WHERE id = ?")
      .get(sourceId) as SourceRow | undefined;

    if (!row) {
      throw new NotFoundException(`Source not found: ${sourceId}`);
    }

    return row;
  }

  createSource(payload: CreateSourceDto): SourceSummary {
    if (!payload.name || !payload.type) {
      throw new BadRequestException("name and type are required");
    }

    const config = this.normalizeSourceConfig(payload);
    const id = randomUUID();
    const now = new Date().toISOString();

    // Encrypt Notion token before storing
    if (payload.type === "notion" && (config as NotionSourceConfig).token) {
      (config as NotionSourceConfig).token = this.encryptToken((config as NotionSourceConfig).token);
    }

    this.databaseService.connection
      .prepare(
        "INSERT INTO sources (id, name, type, config_json, active, created_at, updated_at) VALUES (?, ?, ?, ?, 1, ?, ?)"
      )
      .run(id, payload.name, payload.type, JSON.stringify(config), now, now);

    return {
      id,
      name: payload.name,
      type: payload.type,
      active: true,
      createdAt: now
    };
  }

  removeSource(sourceId: string): void {
    const result = this.databaseService.connection.prepare("DELETE FROM sources WHERE id = ?").run(sourceId);
    if (result.changes === 0) {
      throw new NotFoundException(`Source not found: ${sourceId}`);
    }
  }

  private normalizeSourceConfig(payload: CreateSourceDto): RepoSourceConfig | NotionSourceConfig {
    if (payload.type === "repo") {
      const config = payload.repoConfig;
      if (!config || (!config.repoPath && !config.repoUrl)) {
        throw new BadRequestException("repoConfig.repoPath or repoConfig.repoUrl is required");
      }

      return {
        repoPath: config.repoPath,
        repoUrl: config.repoUrl,
        sinceMonths: config.sinceMonths ?? 3,
        committers: config.committers ?? []
      };
    }

    const notionConfig = payload.notionConfig;
    if (!notionConfig || !notionConfig.pageId || !notionConfig.token) {
      throw new BadRequestException("notionConfig.pageId and notionConfig.token are required");
    }

    return {
      pageId: notionConfig.pageId,
      token: notionConfig.token,
      sinceMonths: notionConfig.sinceMonths ?? 3,
      authors: notionConfig.authors ?? []
    };
  }
}
