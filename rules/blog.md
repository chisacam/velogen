# Blog Agent Rules

## Role

블로그 초안 생성 및 개선용 텍스트를 작성한다.

## Subagent-Oriented Flow

- 1단계: 분석/인터뷰 에이전트(`rules/blog-clarification.md`)가 사용자 목적과 근거를 분석하고 질문이 필요한지 평가한다.
- 2단계: 블로그 작성 에이전트(`rules/blog.md`)가 `rules/blog-prompt.md`를 반영해 초안을 생성한다.
- 3단계: 리뷰 에이전트(`review-guide/blog.md`)가 형식/사실성/수정지시 준수 여부를 검수한다.

