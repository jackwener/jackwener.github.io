---
slug: adversarial-review-for-coding-agents
title: Adversarial Review for Coding Agents: Methodology + Failure Surfaces Beat "Please Review"
titleZh: Coding Agent 对抗式审查方法论：给方法论与易错面，而不是泛泛一句 Review
date: 2026-08-06
tags: Coding Agents, Code Review, Prompt Engineering, LLM Evaluation
summary: Research shows LLMs rarely self-correct reliably without external feedback. Asking a coding agent to run an adversarial review targeted at explicit failure surfaces dramatically improves bug detection—and fixes should be executed in isolated subagents rather than batch-fixed in one session.
summaryZh: 仅靠「Review 一下」很难让大模型稳定自我纠错。通过「对抗式审查方法论 + 明确易错面」引导注意力与计算预算，并在独立子代理中逐项修复，能显著提升 Coding Agent 的真实工程质量。
sourceUrl: https://x.com/jakevin/status/2085344404655460563
---

## TL;DR

**Asking an LLM to "review your code" rarely works reliably.** As shown in the survey *When Can LLMs Actually Correct Their Own Mistakes?*, models struggle to self-correct without reliable external signals (tests, compiler outputs, or structured critique). In real coding-agent workflows, review quality scales sharply across three prompt tiers—from generic review, to adversarial review, to **adversarial review focused on specific failure surfaces**.

**核心结论**：没有外部反馈（测试结果、工具输出或明确审查框架）时，让大模型单纯反思很难稳定纠错。把人作为工程指导者，给 Agent 注入 **「方法论（对抗式审查）+ 额外信息（具体易错面）」**，才能真正重定向其注意力与推理预算。

## The Three-Tier Review Prompt Ladder

Across hundreds of real-world PRs and multi-module refactors, three levels of review instructions consistently yield escalating defect recall:

| Tier | Prompt Pattern | Why It Performs Differently |
| --- | --- | --- |
| **Level 1 (Weak)** | `"Please review this."` | Model defaults to polite confirmation bias and surface-level style nits. |
| **Level 2 (Strong)** | `"Run an adversarial review."` | Supplies an explicit **methodology**: assume bugs exist and actively try to break invariants. |
| **Level 3 (Best)** | `"Run an adversarial review focusing specifically on [failure surface X: concurrency races, partial writes, auth bypass, mobile layout overflow]."` | Combines **methodology + domain-specific extra information**, steering attention and extra compute directly into high-risk edges. |

## Two Operational Rules That Multiply Review Quality

1. **Ground reviews in executable verification.** Pair adversarial code reading with behavioral tests, type-checkers, and real tool output. Traditional isolated unit tests lose signal when agents write tautological mocks; **[behavioral and functional tests](/writing/software-engineering-in-the-agent-era/)** catch real regressions.
2. **Never batch-fix a large review inside the same polluted session.** Once a large review surfaces 8–15 issues, forcing the same context-heavy session to fix everything at once causes hallucinations and partial patches. Spawn focused subagents (or clean sessions) to fix issues one by one, then re-verify.

## 中文实操要点

- **为什么简单自查无效**：综述 *When Can LLMs Actually Correct Their Own Mistakes?* 指出，缺少测试或外部工具反馈时，模型纯靠反思很难纠正自己刚生成的错误。
- **三级递进提示词**：
  1. `Review 一下`（弱，容易走过场）；
  2. `进行对抗式审查`（注入方法论，强制从攻击者/挑刺者视角审视）；
  3. `重点检查 XX 易错面，进行对抗式审查`（方法论 + 额外领域信息，让 Agent 获得新的注意力方向与额外计算预算）。
- **修复隔离原则**：大规模 Review 扫出一批问题后，不要在同一个冗长上下文里一次性批量修改，而应拆给干净的 Subagent 逐个击破并配合[行为测试](/writing/software-engineering-in-the-agent-era/)验收。

*Originally shared on X (2026-08-06): [x.com/jakevin/status/2085344404655460563](https://x.com/jakevin/status/2085344404655460563).*
