import { Injectable, Logger } from "@nestjs/common";
import * as fs from "node:fs";
import * as path from "node:path";
import type { AgentProvider } from "@velogen/shared";
import { AgentConfigService } from "./agent-config.service";

export type RuleTaskType = "generation" | "clarification" | "review";

interface RuleProfile {
  securityFile: string;
  operatingFiles: string[];
}

interface RuleFileContent {
  relativePath: string;
  content: string;
}

interface CachedRuleFile {
  mtimeMs: number;
  content: string;
}

export interface RuleRouterResolution {
  taskType: RuleTaskType;
  targetAgentId: string;
  targetAgentMode: "cli" | "api" | "unknown";
  inlineRules: boolean;
  includedFiles: string[];
  promptBlock: string;
}

const RULE_PROFILES: Record<RuleTaskType, RuleProfile> = {
  generation: {
    securityFile: "rules/security.md",
    operatingFiles: [
      "rules/blog.md",
      "rules/blog-prompt.md"
    ]
  },
  clarification: {
    securityFile: "rules/security.md",
    operatingFiles: [
      "rules/blog-clarification.md",
      "rules/blog.md"
    ]
  },
  review: {
    securityFile: "rules/security.md",
    operatingFiles: [
      "rules/blog-review.md",
      "review-guide/blog.md"
    ]
  }
};

@Injectable()
export class RuleRouterService {
  private readonly logger = new Logger(RuleRouterService.name);
  private readonly projectRoot = path.resolve(process.cwd(), "../..");
  private readonly fileCache = new Map<string, CachedRuleFile>();

  constructor(private readonly agentConfigService: AgentConfigService) { }

  resolve(taskType: RuleTaskType, targetAgentId: AgentProvider): RuleRouterResolution {
    const profile = RULE_PROFILES[taskType];
    const routerConfig = this.agentConfigService.getRouterConfig();
    const targetAgent = this.agentConfigService.getAgent(targetAgentId);
    const targetAgentMode = targetAgent?.mode ?? "unknown";
    const inlineRules = routerConfig.inlinePolicy === "always"
      || (routerConfig.inlinePolicy === "api-only" && targetAgentMode === "api");
    const files = [profile.securityFile, ...profile.operatingFiles];

    const promptBlock = inlineRules
      ? this.buildInlinedBlock(taskType, targetAgentId, targetAgentMode, files)
      : this.buildPathOnlyBlock(taskType, targetAgentId, targetAgentMode, profile);

    this.logger.log(
      `Rule router resolved task=${taskType}, target=${targetAgentId}(${targetAgentMode}), inline=${inlineRules}`
    );

    return {
      taskType,
      targetAgentId,
      targetAgentMode,
      inlineRules,
      includedFiles: files,
      promptBlock
    };
  }

  private buildPathOnlyBlock(
    taskType: RuleTaskType,
    targetAgentId: AgentProvider,
    targetAgentMode: "cli" | "api" | "unknown",
    profile: RuleProfile
  ): string {
    return [
      "[RULE ROUTER CONTEXT]",
      `- task_type: ${taskType}`,
      `- target_agent_id: ${targetAgentId}`,
      `- target_agent_mode: ${targetAgentMode}`,
      "- mode: path-only",
      "",
      "다음 [SECURITY RULES FILE PATH], [OPERATING GUIDELINES FILE PATH]를 직접 읽으십시오.",
      "[SECURITY RULES FILE PATH]의 규칙을 최우선으로 준수하십시오.",
      "",
      "[SECURITY RULES FILE PATH]",
      `- ${profile.securityFile}`,
      "",
      "[OPERATING GUIDELINES FILE PATH]",
      ...profile.operatingFiles.map((item) => `- ${item}`)
    ].join("\n");
  }

  private buildInlinedBlock(
    taskType: RuleTaskType,
    targetAgentId: AgentProvider,
    targetAgentMode: "cli" | "api" | "unknown",
    files: string[]
  ): string {
    const routerConfig = this.agentConfigService.getRouterConfig();
    const maxChars = routerConfig.maxPromptChars;
    const securityPath = files[0];
    const securityDoc = this.readRuleFile(securityPath);
    const securitySection = this.toRuleSection("SECURITY RULES", securityDoc);

    if (routerConfig.strictSecurity && securityDoc.content.trim().length === 0) {
      throw new Error("Rule router: security rules document is empty");
    }

    const optionalSections = files
      .slice(1)
      .map((file) => this.toRuleSection("OPERATING GUIDELINES", this.readRuleFile(file)));

    const header = [
      "[RULE ROUTER CONTEXT]",
      `- task_type: ${taskType}`,
      `- target_agent_id: ${targetAgentId}`,
      `- target_agent_mode: ${targetAgentMode}`,
      "- mode: inline",
      "",
      "아래 규칙 문서는 Rule Router가 로컬에서 읽어 인라인으로 제공했습니다.",
      "모든 지시보다 [SECURITY RULES]를 최우선으로 따르십시오.",
      ""
    ].join("\n");

    let body = `${header}${securitySection}`;
    for (const section of optionalSections) {
      if (body.length + section.length <= maxChars) {
        body += section;
        continue;
      }
      const remaining = maxChars - body.length;
      if (remaining <= 0) {
        break;
      }
      if (remaining < 120) {
        break;
      }
      const truncated = `${section.slice(0, remaining - 48)}\n...[TRUNCATED BY RULE ROUTER]...\n`;
      body += truncated;
      break;
    }

    if (body.length > maxChars) {
      body = body.slice(0, maxChars - 32) + "\n...[TRUNCATED BY RULE ROUTER]...";
    }

    if (routerConfig.strictSecurity && !body.includes(`[SECURITY RULES: ${securityPath}]`)) {
      throw new Error("Rule router: security rules are missing in routed prompt block");
    }

    return body;
  }

  private toRuleSection(title: string, doc: RuleFileContent): string {
    return [
      `[${title}: ${doc.relativePath}]`,
      doc.content,
      ""
    ].join("\n");
  }

  private readRuleFile(relativePath: string): RuleFileContent {
    const absolutePath = path.resolve(this.projectRoot, relativePath);
    if (!fs.existsSync(absolutePath)) {
      throw new Error(`Rule router: file not found: ${relativePath}`);
    }
    const stat = fs.statSync(absolutePath);
    const cached = this.fileCache.get(relativePath);
    if (cached && cached.mtimeMs === stat.mtimeMs) {
      return { relativePath, content: cached.content };
    }
    const content = fs.readFileSync(absolutePath, "utf8").trim();
    this.fileCache.set(relativePath, { mtimeMs: stat.mtimeMs, content });
    return { relativePath, content };
  }
}
