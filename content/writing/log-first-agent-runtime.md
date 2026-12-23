---
slug: log-first-agent-runtime
title: Log-First Agent Runtime: Why Apache Maka Chose Fail-Closed Crash Recovery
titleZh: Log-First Agent 运行时：为什么 Apache Maka 选择了 Fail-Closed 崩溃恢复
date: 2026-08-24
tags: Agent Harness, Apache Maka, Distributed Systems, WAL, Event Sourcing
summary: Two independent agent harnesses (Pi and Apache Maka) converged on the exact same database-inspired pipeline—durable facts → run state → model context → UI—yet made opposite engineering calls on crash recovery and concurrency.
summaryZh: 两个独立研发的 Agent Harness（Pi 与 Apache Maka）殊途同归地收敛到同一套源于数据库内核的 log-first 架构，但在崩溃恢复与并发模型上做出了截然相反的工程取舍。
sourceUrl: https://x.com/jakevin/status/2091826341683528157
---

## TL;DR

**The AI agent harness layer is converging on decades-old database and operating-system primitives: write-ahead logs (WAL), event sourcing, and explicit tool side-effect boundaries.** When two independent teams (Pi and Apache Maka) build the same pipeline—`durable facts → run state → model context → UI → re-reduce after crash`—the direction is clear. The real engineering trade-off lies in **crash recovery** (optimistic resume vs. fail-closed sealing) and **concurrency** (in-session lanes vs. child sessions).

**核心结论**：AI Agent Harness 运行时正在全面收敛到操作系统与数据库沉淀了数十年的工程共识——WAL、事件溯源与工具副作用边界（`先落意图 → 执行副作用 → 落结果`）。Apache Maka 与 Pi 独立收敛到了同一架构主干，但 Maka 为面向真实副作用的长周期任务选择了更保守、绝不盲目重放的 **fail-closed** 恢复路径。

## Why Agent Runtimes Converge on Database Architecture

When Pi published its harness v2 design, we diffed it against Apache Maka's log-first runtime design line by line. Despite zero shared terminology, type names, or document structure, both independently landed on the same core invariants:

1. **Log is truth; state is projection.** Every step flows through `durable facts → run state → model context → UI`, and crash recovery re-reduces from the durable log rather than trusting in-memory state.
2. **Explicit tool side-effect boundary.** Every external tool call follows `persist intent → perform effect → persist result`—the exact WAL / Saga / durable-workflow pattern database engineers have relied on for decades.

Maka's log-first runtime chapter landed on July 12, 2026, and Pi's `harness-v2.md` followed on July 29, 2026. Independent convergence from two unrelated teams is the strongest signal that the underlying abstraction is right.

## Where Maka and Pi Diverge: Crash Recovery & Concurrency

The interesting engineering lessons live in the divergence, not the similarity:

| Dimension | Pi Harness | Apache Maka (Incubating) |
| --- | --- | --- |
| **Crash Recovery** | Suspends the original operation; `resume()` continues it. Tools marked `replay: safe` may re-execute. | **Fail-closed**: seals the old Run into a terminal state and mints a fresh `runId / invocationId / turnId`. Indeterminate tool state (`T1` recorded, `T2` missing) parks instead of guessing. |
| **Recovery Semantics** | `resume the durable operation` | `close old attempt → prove safety → create continuation` |
| **Concurrency Unit** | Lanes inside a shared conversation tree (similar to git branches). | At most one root execution per Session; parallelism comes from separate child Sessions scheduled by an Agent Graph control plane. |
| **Primary Trade-off** | Faster recovery and a lighter mental model. | Heavier resume in exchange for never repeating an unverified external side effect. |

## Why Apache Maka Chose Fail-Closed

There are no silver bullets in systems engineering. The right question is never "which design looks cleaner in a diagram," but **whether the failure mode is acceptable for the workload you actually target**.

Apache Maka is designed for [long-running autonomous tasks](/writing/infra-is-all-you-need/) that touch real external systems—git pushes, deployments, messages, and production APIs. In those environments, blindly re-executing a side-effecting tool based on a generic tool-level flag costs far more than taking an extra step to seal the previous attempt, prove safety, and mint a clean continuation.

## 中文要点梳理

在把数据库内核工程经验引入 AI Agent 运行时之后，**「日志是唯一事实来源，状态只是投影」** 成了最稳固的底座：

- **统一主干**：`durable facts → run state → model context → UI`，崩溃后直接基于持久化日志重新归约（re-reduce），工具调用严格遵守 `persist intent → perform effect → persist result`。
- **关键分叉（崩溃恢复）**：Pi 选择挂起原操作并在恢复时按工具声明重放；Apache Maka 选择 **fail-closed**——旧 Run 先封存为终态，绝不复活原 Run，而是核验安全边界后生成全新的 `runId / invocationId / turnId` 续跑。一旦某次外部工具调用处于「已落意图、未落结果」的不确定态，宁可停住等确认，也不冒重复执行外部副作用的风险。
- **工程取舍**：没有银弹，只有对目标场景代价的清醒判断。长周期生产 Agent 宁可恢复重一点，也绝不能重复扣款、重复发布或重复外发。

*Originally shared on X (2026-08-24): [x.com/jakevin/status/2091826341683528157](https://x.com/jakevin/status/2091826341683528157). Project: [Apache Maka (Incubating)](https://github.com/apache/maka).*
