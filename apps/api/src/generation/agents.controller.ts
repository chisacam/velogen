import { Controller, Get } from "@nestjs/common";
import { AgentConfigService } from "./agent-config.service";

@Controller("agents")
export class AgentsController {
    constructor(private readonly agentConfigService: AgentConfigService) { }

    @Get()
    getAgents() {
        return this.agentConfigService.getAgents();
    }
}
