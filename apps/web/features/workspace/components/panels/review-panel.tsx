import { useState } from "react";
import { type BlogReviewResult, type BlogReviewSuggestion } from "@velogen/shared";
import styles from "./review-panel.module.css";
import commonStyles from "./common-panel.module.css";

type ReviewSeverity = NonNullable<BlogReviewSuggestion["severity"]>;

const SEVERITY_ORDER: Array<ReviewSeverity | undefined> = ["high", "medium", "low", undefined];
const SEVERITY_LABELS: Record<ReviewSeverity, string> = {
  high: "중요",
  medium: "보통",
  low: "사소"
};
const SEVERITY_CLASSES: Record<ReviewSeverity, string> = {
  high: styles.severityHigh,
  medium: styles.severityMedium,
  low: styles.severityLow
};

type ReviewPanelProps = {
  isReviewing: boolean;
  reviewResult: BlogReviewResult | null;
  onApplySuggestion: (index: number) => void;
  onClose: () => void;
  postBodyDraft: string;
  onReviewPost: () => Promise<void>;
};

export function ReviewPanel({
  isReviewing,
  reviewResult,
  onApplySuggestion,
  onClose,
  postBodyDraft,
  onReviewPost
}: ReviewPanelProps) {
  const [isOpen, setIsOpen] = useState(false);
  const reviewSuggestions = reviewResult?.suggestions ?? [];
  const suggestionEntries = reviewSuggestions.map((suggestion, index) => ({ suggestion, index }));
  const groupedSuggestions = SEVERITY_ORDER
    .map((severity) => ({
      severity,
      entries: suggestionEntries.filter((entry) => entry.suggestion.severity === severity)
    }))
    .filter((group) => group.entries.length > 0);
  const allApplied = reviewSuggestions.length > 0
    && reviewSuggestions.every((suggestion) => !postBodyDraft.includes(suggestion.originalText));

  return (
    <section className={`${commonStyles.collapsiblePanel} reviewPanel ${!isOpen ? commonStyles.collapsed : ""}`} aria-live="polite">
      <div className={commonStyles.panelHeaderRow}>
        <button
          type="button"
          className={commonStyles.panelToggle}
          aria-expanded={isOpen}
          onClick={() => setIsOpen(!isOpen)}
        >
          <span>Review & Suggestions</span>
          {reviewResult?.suggestions?.length ? <span className={commonStyles.panelMeta}>{reviewResult.suggestions.length} suggestions</span> : null}
        </button>
      </div>

      {isOpen && (
        <div className={styles.reviewContentWrapper}>
          <div className={styles.genPanelActions}>
            <button
              type="button"
              className={`primary ${commonStyles.tinyButton} ${styles.reviewDraftBtn}`}
              onClick={() => void onReviewPost()}
              disabled={isReviewing || !postBodyDraft}
            >
              {isReviewing ? "리뷰 중..." : "Review Draft"}
            </button>
            {reviewResult && (
              <button type="button" className={`secondary ${commonStyles.tinyButton}`} onClick={onClose} title="리뷰 초기화">
                초기화
              </button>
            )}
          </div>

          {isReviewing ? (
            <p className={`${commonStyles.editorEmptyHint} ${styles.reviewingHint}`}>AI가 글을 리뷰하고 있습니다...</p>
          ) : reviewResult && reviewResult.suggestions ? (
            <div className={styles.suggestionsList}>
              {reviewResult.suggestions.length > 0 ? (
                groupedSuggestions.map((group) => (
                  <section key={group.severity ?? "unclassified"} className={styles.severitySection}>
                    <div className={styles.severitySectionHeader}>
                      <strong>{group.severity ? SEVERITY_LABELS[group.severity] : "미분류"}</strong>
                      {group.severity ? (
                        <span className={`${styles.severityBadge} ${SEVERITY_CLASSES[group.severity]}`}>
                          {SEVERITY_LABELS[group.severity]}
                        </span>
                      ) : null}
                    </div>
                    {group.entries.map(({ suggestion, index }) => {
                      const isApplyable = postBodyDraft.includes(suggestion.originalText);

                      return (
                        <div key={index} className={`${styles.suggestionCard} ${!isApplyable ? styles.disabled : ""}`}>
                          <p className={styles.suggestionReason}><strong>이유:</strong> {suggestion.reason}</p>

                          <div className={styles.suggestionDiff}>
                            <div className={styles.diffOriginal}>
                              <span className={styles.diffLabel}>기존</span>
                              <p>{suggestion.originalText}</p>
                            </div>
                            <div className={styles.diffSuggested}>
                              <span className={styles.diffLabel}>제안</span>
                              <p>{suggestion.suggestedText}</p>
                            </div>
                          </div>

                          <div className={styles.suggestionActions}>
                            <button
                              type="button"
                              className="applySuggestionButton"
                              onClick={() => onApplySuggestion(index)}
                              disabled={!isApplyable}
                              title={!isApplyable ? "원문이 에디터에서 변경되어 적용할 수 없습니다." : "제안 직접 적용"}
                            >
                              {isApplyable ? "제안 적용" : "적용 완료"}
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </section>
                ))
              ) : (
                <p className={`${commonStyles.editorEmptyHint} ${styles.noSuggestionsHint}`}>개선 제안이 없습니다.</p>
              )}
              {allApplied ? (
                <div className={styles.reReviewPrompt}>
                  <p>모든 제안을 적용했습니다. 수정된 글을 다시 리뷰할까요?</p>
                  <button
                    type="button"
                    className={`primary ${commonStyles.tinyButton}`}
                    onClick={() => void onReviewPost()}
                    disabled={isReviewing}
                  >
                    다시 리뷰
                  </button>
                </div>
              ) : null}
            </div>
          ) : (
            <p className={`${commonStyles.editorEmptyHint} ${styles.notReviewedHint}`}>아직 리뷰를 진행하지 않았습니다. 위에 있는 버튼을 클릭해 리뷰를 시작하세요.</p>
          )}
        </div>
      )}
    </section>
  );
}
