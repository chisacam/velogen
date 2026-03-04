import { Injectable, Logger, OnModuleInit } from "@nestjs/common";
import * as fs from "node:fs";
import * as path from "node:path";
import type { AgentConfig, AgentsFileConfig, CliAgentConfig, RuleRouterConfig } from "@velogen/shared";

const DEFAULT_AGENTS: AgentConfig[] = [
    {
        id: "claude-cli",
        name: "Claude (CLI)",
        provider: "claude",
        mode: "cli",
        command: "claude",
        args: ["--print", "--skip-git-repo-check"]
    },
    {
        id: "claude-api",
        name: "Claude (API)",
        provider: "claude",
        mode: "api",
        model: "claude-4-6-sonnet-latest"
    },
    {
        id: "codex-cli",
        name: "Codex (CLI)",
        provider: "codex",
        mode: "cli",
        command: "codex",
        args: ["exec", "--full-auto", "--skip-git-repo-check"]
    },
    {
        id: "codex-api",
        name: "Codex (API)",
        provider: "codex",
        mode: "api",
        model: "o5-mini"
    },
    {
        id: "gemini-cli",
        name: "Gemini (CLI)",
        provider: "gemini",
        mode: "cli",
        command: "gemini",
        args: []
    },
    {
        id: "gemini-api",
        name: "Gemini (API)",
        provider: "gemini",
        mode: "api",
        model: "gemini-3.1-pro-preview"
    },
    {
        id: "opencode-cli",
        name: "Opencode (CLI)",
        provider: "opencode",
        mode: "cli",
        command: "opencode",
        args: ["run"]
    },
    {
        id: "mock",
        name: "Mock (로컬 테스트)",
        provider: "mock",
        mode: "cli"
    }
];

const DEFAULT_ROUTER_CONFIG: RuleRouterConfig = {
    enabled: true,
    strictSecurity: true,
    inlinePolicy: "always",
    maxPromptChars: 32000
};

const DEFAULT_CONFIG: AgentsFileConfig = {
    router: DEFAULT_ROUTER_CONFIG,
    agents: DEFAULT_AGENTS
};

@Injectable()
export class AgentConfigService implements OnModuleInit {
    private readonly logger = new Logger(AgentConfigService.name);
    private configPath: string;
    private agents: AgentConfig[] = [];
    private routerConfig: RuleRouterConfig = DEFAULT_ROUTER_CONFIG;

    constructor() {
        // Determine project root. In dev, apps/api is CWD.
        this.configPath = path.resolve(process.cwd(), "../../agents.json");
    }

    onModuleInit() {
        this.loadConfig();

        // In dev situations watch file can be handy. 
        // Just wrap in try catch to avoid watching issues
        try {
            if (fs.existsSync(this.configPath)) {
                fs.watchFile(this.configPath, { interval: 1000 }, () => {
                    this.logger.log("agents.json file changed, reloading config...");
                    this.loadConfig();
                });
            }
        } catch (err) {
            this.logger.warn(`Failed to attach file watcher: ${err instanceof Error ? err.message : String(err)}`);
        }
    }

    private loadConfig() {
        try {
            if (!fs.existsSync(this.configPath)) {
                this.logger.log(`Creating default agents.json at ${this.configPath}`);
                fs.writeFileSync(
                    this.configPath,
                    JSON.stringify(DEFAULT_CONFIG, null, 2),
                    "utf8"
                );
            }
            const raw = fs.readFileSync(this.configPath, "utf8");
            const parsed = JSON.parse(raw) as Partial<AgentsFileConfig>;
            const parsedAgents = Array.isArray(parsed.agents) ? parsed.agents : [];
            this.agents = parsedAgents.length > 0 ? parsedAgents : DEFAULT_AGENTS;
            this.routerConfig = this.normalizeRouterConfig(parsed.router, this.agents);
            this.logger.log(
                `Loaded agents config (agents: ${this.agents.length})`
            );
        } catch (err) {
            this.logger.error(
                `Failed to load agents.json: ${err instanceof Error ? err.message : String(err)}`
            );
            if (this.agents.length === 0) {
                this.agents = DEFAULT_AGENTS;
            }
            this.routerConfig = DEFAULT_ROUTER_CONFIG;
        }
    }

    private normalizeRouterConfig(
        candidate: Partial<RuleRouterConfig> | undefined,
        agents: AgentConfig[]
    ): RuleRouterConfig {
        const inlinePolicy = candidate?.inlinePolicy === "api-only" || candidate?.inlinePolicy === "always"
            ? candidate.inlinePolicy
            : DEFAULT_ROUTER_CONFIG.inlinePolicy;
        const merged: RuleRouterConfig = {
            enabled: candidate?.enabled ?? DEFAULT_ROUTER_CONFIG.enabled,
            strictSecurity: candidate?.strictSecurity ?? DEFAULT_ROUTER_CONFIG.strictSecurity,
            inlinePolicy,
            maxPromptChars: Number.isFinite(candidate?.maxPromptChars)
                ? Math.max(4000, Math.floor(candidate?.maxPromptChars ?? DEFAULT_ROUTER_CONFIG.maxPromptChars))
                : DEFAULT_ROUTER_CONFIG.maxPromptChars
        };
        return merged;
    }

    getAgents(): AgentConfig[] {
        return this.agents;
    }

    getCliAgents(): CliAgentConfig[] {
        return this.agents.filter((agent): agent is CliAgentConfig => agent.mode === "cli");
    }

    getAgent(id: string): AgentConfig | undefined {
        return this.agents.find((a) => a.id === id);
    }

    getRouterConfig(): RuleRouterConfig {
        return this.routerConfig;
    }
}
