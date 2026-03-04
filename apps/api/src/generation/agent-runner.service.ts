import { Injectable, Logger } from "@nestjs/common";
import spawn from "cross-spawn";
import { homedir } from "node:os";
import type { AgentProvider } from "@velogen/shared";
import { AgentConfigService } from "./agent-config.service";
import { AgentApiService } from "./agent-api.service";

export type AgentRunTaskType = "generation" | "clarification" | "review" | "router";

interface AgentRunOptions {
  taskType?: AgentRunTaskType;
}

/**
 * 각 AI 에이전트 CLI와 통신하는 서비스.
 * configuration(agents.json)에 따라 CLI 또는 API 호출로 라우팅합니다.
 */
@Injectable()
export class AgentRunnerService {
  private readonly logger = new Logger(AgentRunnerService.name);

  constructor(
    private readonly agentConfigService: AgentConfigService,
    private readonly agentApiService: AgentApiService
  ) { }

  /** 프롬프트를 지정된 프로바이더에 전달하고 결과를 반환합니다. */
  async run(
    prompt: string,
    providerId: Exclude<AgentProvider, "mock">,
    options?: AgentRunOptions
  ): Promise<string> {
    const agent = this.agentConfigService.getAgent(providerId);
    const taskType = options?.taskType ?? "unspecified";

    if (!agent) {
      this.logger.warn(
        `Agent configuration not found for: ${providerId} (taskType: ${taskType}), falling back to mock`
      );
      return this.fallback(prompt, providerId);
    }

    this.logger.log(`[${providerId}] Running agent (mode: ${agent.mode}, taskType: ${taskType})`);

    try {
      let output = "";
      if (agent.mode === "api") {
        output = await this.agentApiService.run(prompt, agent);
      } else {
        const { command, args, stdinInput } = this.resolveCliOptions(agent, prompt);
        this.logger.log(
          `[${providerId}] Running CLI: ${command} (taskType: ${taskType})`
        );
        output = await this.spawnWithStdin(command, args, stdinInput);
      }

      if (!output || output.length === 0) {
        this.logger.warn(`[${providerId}] Empty output (taskType: ${taskType}), falling back to mock`);
        return this.fallback(prompt, providerId);
      }
      return output;
    } catch (error) {
      this.logger.warn(
        `[${providerId}] Failed (taskType: ${taskType}) — ${error instanceof Error ? error.message : String(error)}`
      );
      return this.fallback(prompt, providerId);
    }
  }

  async runStream(
    prompt: string,
    providerId: Exclude<AgentProvider, "mock">,
    onChunk: (chunk: string) => void,
    options?: AgentRunOptions
  ): Promise<string> {
    const agent = this.agentConfigService.getAgent(providerId);
    const taskType = options?.taskType ?? "unspecified";

    if (!agent) {
      this.logger.warn(
        `Agent configuration not found for: ${providerId} (taskType: ${taskType}), falling back to mock`
      );
      const fallbackMsg = this.fallback(prompt, providerId);
      onChunk(fallbackMsg);
      return fallbackMsg;
    }

    this.logger.log(`[${providerId}] Running agent stream (mode: ${agent.mode}, taskType: ${taskType})`);

    try {
      let output = "";
      if (agent.mode === "api") {
        output = await this.agentApiService.runStream(prompt, agent, onChunk);
      } else {
        const { command, args, stdinInput } = this.resolveCliOptions(agent, prompt);
        this.logger.log(
          `[${providerId}] Running CLI stream: ${command} (taskType: ${taskType})`
        );
        output = await this.spawnWithStdin(command, args, stdinInput, onChunk);
      }

      if (!output || output.length === 0) {
        this.logger.warn(`[${providerId}] Empty output (taskType: ${taskType}), falling back to mock`);
        const fallbackMsg = this.fallback(prompt, providerId);
        onChunk(fallbackMsg);
        return fallbackMsg;
      }
      return output;
    } catch (error) {
      this.logger.warn(
        `[${providerId}] Stream failed (taskType: ${taskType}) — ${error instanceof Error ? error.message : String(error)}`
      );
      const fallbackMsg = this.fallback(prompt, providerId);
      onChunk(fallbackMsg);
      return fallbackMsg;
    }
  }

  // ---------------------------------------------------------------------------
  // Private helpers
  // ---------------------------------------------------------------------------

  private resolveCliOptions(
    config: { command?: string; args?: string[]; provider: string },
    prompt: string
  ): { command: string; args: string[]; stdinInput: string } {
    let command = config.command;
    const args = config.args ? [...config.args] : [];
    let stdinInput = prompt;

    if (!command) {
      command = config.provider;
    }

    if (config.provider === "gemini") {
      // Gemini expects prompt as argument
      if (!args.includes("--prompt")) {
        args.push("--prompt", prompt);
      }
      stdinInput = "";
    }

    return { command, args, stdinInput };
  }

  /**
   * 자식 프로세스를 생성하고 stdin으로 입력을 전달한 뒤 stdout을 수집합니다.
   * 타임아웃은 5분입니다.
   */
  private spawnWithStdin(
    command: string,
    args: string[],
    input: string,
    onChunk?: (chunk: string) => void
  ): Promise<string> {
    return new Promise((resolve, reject) => {
      // cross-spawn: Windows의 .cmd 래퍼를 shell 없이 자동 처리
      const child = spawn(command, args, {
        stdio: ["pipe", "pipe", "pipe"],
        cwd: homedir(),
        env: { ...process.env }
      });

      let stdout = "";
      let stderr = "";
      let settled = false;

      const settle = (fn: () => void): void => {
        if (!settled) {
          settled = true;
          fn();
        }
      };

      // 5분 타임아웃
      const timer = setTimeout(() => {
        child.kill();
        settle(() => reject(new Error("Agent process timed out (5 min)")));
      }, 600_000);

      child.stdout!.on("data", (chunk: Buffer) => {
        const text = chunk.toString("utf8");
        stdout += text;
        if (onChunk && text.length > 0) {
          onChunk(text);
        }
      });

      child.stderr!.on("data", (chunk: Buffer) => {
        stderr += chunk.toString("utf8");
      });

      child.on("close", (code) => {
        clearTimeout(timer);
        // stdout 우선, 없으면 stderr 사용 (일부 CLI는 stderr로 출력)
        const output = (stdout.trim().length > 0 ? stdout : stderr).trim();
        if (onChunk && stdout.trim().length === 0 && output.length > 0) {
          onChunk(output);
        }
        if (code === 0) {
          settle(() => resolve(output));
        } else {
          settle(() =>
            reject(
              new Error(
                `Process exited with code ${code ?? "null"}: ${stderr.slice(0, 400) || "(no stderr)"}`
              )
            )
          );
        }
      });

      child.on("error", (err) => {
        clearTimeout(timer);
        settle(() => reject(err));
      });

      // stdin으로 프롬프트 전달 후 닫기
      try {
        child.stdin!.write(input, "utf8");
        child.stdin!.end();
      } catch (writeErr) {
        child.kill();
        settle(() => reject(writeErr));
      }
    });
  }

  /** CLI 실패 시 사용자에게 원인을 안내하는 목 응답을 반환합니다. */
  private fallback(prompt: string, provider: string): string {
    const body = prompt.length > 1200 ? `${prompt.slice(0, 1200)}\n\n...(truncated)` : prompt;
    return [
      "# Generated Blog Draft (Fallback)",
      "",
      `> **주의**: \`${provider}\` 에이전트 실행에 실패하여 목 응답으로 대체되었습니다.`,
      ">",
      `> \`${provider}\` CLI가 설치되어 있고 PATH에 등록되어 있는지 확인하세요.`,
      "> 서버 로그에서 자세한 오류 내용을 확인할 수 있습니다.",
      "",
      "## 에이전트 설정 방법",
      "",
      "**Claude**: `npm install -g @anthropic-ai/claude-code` 후 `claude --print` 동작 확인",
      "**Codex**: `npm install -g @openai/codex` 후 `codex --approval-mode full-auto` 동작 확인",
      "**Opencode**: 공식 문서에 따라 설치 후 `opencode run` 동작 확인",
      "**Gemini**: `npm install -g @google/gemini-cli` 후 `gemini` 동작 확인",
      "",
      "## 포함된 컨텍스트 (디버그용)",
      "",
      "```",
      body,
      "```"
    ].join("\n");
  }
}
