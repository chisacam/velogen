import { useState } from "react";
import { type SessionPanelProps } from "./panel-types";
import commonStyles from "./common-panel.module.css";

const PROVIDER_DESCRIPTIONS: Record<string, string> = {
  claude: "Anthropic Claude API - 고품질 한국어",
  gemini: "Google Gemini API - 빠른 처리",
  codex: "OpenAI Codex CLI - 로컬 실행",
  mock: "Mock - 테스트용 더미 에이전트"
};

export function SessionPanel({
  sessionTitle,
  setSessionTitle,
  onCreateSession,
  selectedSessionId,
  setSelectedSessionId,
  sessions,
  agents,
  provider,
  setProvider,
  selectedSession,
  onUpdateConfig,
  onDeleteSession
}: SessionPanelProps) {
  const [sortOrder, setSortOrder] = useState<"activity" | "name">("activity");
  const sortedSessions = [...sessions].sort((a, b) => {
    if (sortOrder === "name") {
      return a.title.localeCompare(b.title);
    }

    const aDate = a.lastGeneratedAt ?? a.updatedAt;
    const bDate = b.lastGeneratedAt ?? b.updatedAt;
    return new Date(bDate).getTime() - new Date(aDate).getTime();
  });

  return (
    <div className={`${commonStyles.workspaceBody} ${commonStyles.card}`}>
      <div className="grid two">
        <div>
          <h3>Create Session</h3>
          <form
            onSubmit={(event) => {
              void onCreateSession(event);
            }}
            className="form"
          >
            <label>
              Session Title
              <input value={sessionTitle} onChange={(event) => setSessionTitle(event.target.value)} required />
            </label>
            <button type="submit">Create Session</button>
          </form>
        </div>

        <div>
          {sessions.length === 0 ? (
            <div className={commonStyles.emptyStateCard}>
              <h4>워크플로 시작하기</h4>
              <ol>
                <li>세션 생성 →</li>
                <li>소스(Git/Notion) 추가 →</li>
                <li>에이전트 선택 →</li>
                <li>블로그 생성</li>
              </ol>
              <p>위 폼에서 첫 세션을 만들어 보세요.</p>
            </div>
          ) : (
            <>
              <h3>Session Control</h3>
              <div className={commonStyles.sessionListHeader}>
                <strong>Active Session</strong>
                <div className={commonStyles.sortToggleGroup}>
                  <button
                    type="button"
                    className={`${commonStyles.sortToggle} ${sortOrder === "activity" ? commonStyles.sortToggleActive : ""}`}
                    onClick={() => setSortOrder("activity")}
                  >
                    최근 활동
                  </button>
                  <button
                    type="button"
                    className={`${commonStyles.sortToggle} ${sortOrder === "name" ? commonStyles.sortToggleActive : ""}`}
                    onClick={() => setSortOrder("name")}
                  >
                    이름순
                  </button>
                </div>
              </div>
              <div className={commonStyles.sessionCardList}>
                {sortedSessions.map((session) => (
                  <button
                    key={session.id}
                    type="button"
                    className={`${commonStyles.sessionCard} ${selectedSessionId === session.id ? commonStyles.sessionCardActive : ""}`}
                    onClick={() => setSelectedSessionId(session.id)}
                  >
                    <div className={commonStyles.sessionCardTitle}>{session.title}</div>
                    <div className={commonStyles.sessionCardMeta}>
                      {session.postCount !== undefined && session.postCount > 0 ? (
                        <span className={commonStyles.sessionCardBadge}>{session.postCount}개 포스트</span>
                      ) : null}
                      <span className={commonStyles.sessionCardDate}>
                        {session.lastGeneratedAt
                          ? new Date(session.lastGeneratedAt).toLocaleDateString()
                          : new Date(session.updatedAt).toLocaleDateString()}
                      </span>
                    </div>
                  </button>
                ))}
              </div>

              <label>Generator</label>
              <div className={commonStyles.agentCardGroup}>
                {agents.map((agent) => (
                  <label
                    key={agent.id}
                    className={`${commonStyles.agentCard} ${provider === agent.id ? commonStyles.agentCardSelected : ""}`}
                  >
                    <input
                      type="radio"
                      name="provider"
                      value={agent.id}
                      checked={provider === agent.id}
                      onChange={() => setProvider(agent.id)}
                    />
                    <span className={commonStyles.agentCardIcon}>{agent.mode === "api" ? "☁️" : "💻"}</span>
                    <span className={commonStyles.agentCardName}>{agent.name}</span>
                    <span className={commonStyles.agentCardDesc}>
                      {PROVIDER_DESCRIPTIONS[agent.provider] ?? agent.provider}
                    </span>
                  </label>
                ))}
              </div>
              <div className="row">
                <button type="button" onClick={() => void onUpdateConfig()}>
                  Save Options
                </button>
                <button type="button" className="ghost" onClick={() => void onDeleteSession()}>
                  Delete Session
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
