import { Injectable, Logger } from "@nestjs/common";
import Anthropic from "@anthropic-ai/sdk";
import { GoogleGenerativeAI } from "@google/generative-ai";
import OpenAI from "openai";
import type { ApiAgentConfig } from "@velogen/shared";

@Injectable()
export class AgentApiService {
    private readonly logger = new Logger(AgentApiService.name);
    private anthropic?: Anthropic;
    private gemini?: GoogleGenerativeAI;
    private openai?: OpenAI;

    constructor() {
        if (process.env.ANTHROPIC_API_KEY) {
            this.anthropic = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });
        }
        if (process.env.GEMINI_API_KEY) {
            this.gemini = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);
        }
        if (process.env.OPENAI_API_KEY) {
            this.openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
        }
    }

    async run(prompt: string, config: ApiAgentConfig): Promise<string> {
        const provider = config.provider.toLowerCase();
        const model = config.model || this.getDefaultModel(provider);

        this.logger.log(`[${provider}] Running API with model: ${model}`);

        if (provider === "claude") return this.runClaude(prompt, model);
        if (provider === "gemini") return this.runGemini(prompt, model);
        if (provider === "codex" || provider === "openai") return this.runOpenAI(prompt, model);

        throw new Error(`Unsupported API provider: ${provider}`);
    }

    async runStream(
        prompt: string,
        config: ApiAgentConfig,
        onChunk: (chunk: string) => void
    ): Promise<string> {
        const provider = config.provider.toLowerCase();
        const model = config.model || this.getDefaultModel(provider);

        this.logger.log(`[${provider}] Running API(stream) with model: ${model}`);

        if (provider === "claude") return this.runClaudeStream(prompt, model, onChunk);
        if (provider === "gemini") return this.runGeminiStream(prompt, model, onChunk);
        if (provider === "codex" || provider === "openai") return this.runOpenAIStream(prompt, model, onChunk);

        throw new Error(`Unsupported API provider: ${provider}`);
    }

    private getDefaultModel(provider: string): string {
        switch (provider) {
            case "claude": return "claude-4-6-sonnet-latest";
            case "gemini": return "gemini-3-pro-preview";
            case "codex": return "gpt-5.3-codex";
            case "openai": return "gpt-5-mini";
            default: return "";
        }
    }

    private async runClaude(prompt: string, model: string): Promise<string> {
        if (!this.anthropic) throw new Error("ANTHROPIC_API_KEY is not set");
        const response = await this.anthropic.messages.create({
            model,
            max_tokens: 8192,
            messages: [{ role: "user", content: prompt }]
        });
        return response.content
            .filter((block) => block.type === "text")
            .map((block) => (block as Anthropic.TextBlock).text)
            .join("\n");
    }

    private async runClaudeStream(prompt: string, model: string, onChunk: (chunk: string) => void): Promise<string> {
        if (!this.anthropic) throw new Error("ANTHROPIC_API_KEY is not set");
        const stream = await this.anthropic.messages.stream({
            model,
            max_tokens: 8192,
            messages: [{ role: "user", content: prompt }]
        });

        let fullText = "";
        for await (const event of stream) {
            if (event.type === "content_block_delta" && event.delta.type === "text_delta") {
                const text = event.delta.text;
                fullText += text;
                onChunk(text);
            }
        }
        return fullText;
    }

    private async runGemini(prompt: string, model: string): Promise<string> {
        if (!this.gemini) throw new Error("GEMINI_API_KEY is not set");
        const genModel = this.gemini.getGenerativeModel({ model });
        const response = await genModel.generateContent(prompt);
        return response.response.text();
    }

    private async runGeminiStream(prompt: string, model: string, onChunk: (chunk: string) => void): Promise<string> {
        if (!this.gemini) throw new Error("GEMINI_API_KEY is not set");
        const genModel = this.gemini.getGenerativeModel({ model });
        const response = await genModel.generateContentStream(prompt);
        let fullText = "";
        for await (const chunk of response.stream) {
            const text = chunk.text();
            fullText += text;
            onChunk(text);
        }
        return fullText;
    }

    private async runOpenAI(prompt: string, model: string): Promise<string> {
        if (!this.openai) throw new Error("OPENAI_API_KEY is not set");
        const response = await this.openai.chat.completions.create({
            model,
            messages: [{ role: "user", content: prompt }]
        });
        return response.choices[0]?.message?.content || "";
    }

    private async runOpenAIStream(prompt: string, model: string, onChunk: (chunk: string) => void): Promise<string> {
        if (!this.openai) throw new Error("OPENAI_API_KEY is not set");
        const stream = await this.openai.chat.completions.create({
            model,
            messages: [{ role: "user", content: prompt }],
            stream: true,
        });
        let fullText = "";
        for await (const chunk of stream) {
            const text = chunk.choices[0]?.delta?.content || "";
            fullText += text;
            onChunk(text);
        }
        return fullText;
    }
}
