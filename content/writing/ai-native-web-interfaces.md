---
slug: ai-native-web-interfaces
title: AI-Native Web Interfaces: Deterministic CLI Adapters, BrowserMCP, and Human+Agent Browsers
titleZh: AI Native 网页交互范式：确定性 CLI 适配器、BrowserMCP 与人机共用浏览器
date: 2026-11-14
tags: OpenCLI, Kaze, BrowserMCP, Browser Automation, AI Agents
summary: Driving a browser via LLM screenshots on every call is slow, fragile, and expensive. Three lessons from building OpenCLI, BrowserMCP, and Kaze: keep command interfaces stable once models learn them, stay close to Playwright idioms, and let humans and agents share real authenticated tabs cleanly.
summaryZh: 每次都靠大模型截图点击网页既烧 Token 又不稳定。来自 OpenCLI、BrowserMCP 与 Kaze 的三条一线工程经验：接口一旦进入模型后训练就应保持稳定、浏览器原语贴近 Playwright 范式、用人机共享真实登录态替代导出 Cookie。
sourceUrl: https://x.com/jakevin/status/2121520350500716972
---

## TL;DR

**The web was designed for human eyeballs, not LLM context windows.** Running a vision-LLM loop to click through every page wastes tokens and breaks on minor DOM shifts. Building **OpenCLI**, **BrowserMCP**, and **Kaze** led to three durable design principles for agent-web interaction: **compile repetitive web actions into deterministic adapters**, **respect the API idioms models already master**, and **reuse real authenticated browser sessions safely**.

**核心结论**：把网页接给 AI Agent 有三条经过实战验证的原则——① 高频路径沉淀为确定性 CLI 适配器（一次探索，零 Token 复用）；② 尊重模型先验知识（接口稳定 + Playwright-like 语义）；③ 安全复用本机真实登录态，支持人机随时无缝接管。

## 1. Compile Once, Execute Deterministically (OpenCLI)

Pure LLM-driven browser loops treat every run as a fresh exploration problem. **OpenCLI** flips the workflow: use an agent to explore a site and build a deterministic adapter once, then execute that adapter as a fast, zero-LLM-cost CLI command (`json` / `yaml` / `md` / `table` output) while reusing your logged-in Chrome via extension—no cookie exports, no credential leaks.

Just as importantly, **interface stability becomes a first-class asset once models are post-trained on your CLI**. Across OpenCLI v2.x, we deliberately kept core click, input, and execution contracts stable so frontier models that already know OpenCLI work reliably out of the box.

## 2. Stay Close to Idioms Models Already Know (BrowserMCP)

When designing **BrowserMCP** for teams that prefer MCP + browser extension over CLI, one lesson stood out immediately: **don't stray far from Playwright semantics**. Even when not wrapping Playwright directly, keeping a Playwright-like mental model pays massive reliability dividends because coding models already have deep mastery of Playwright patterns.

## 3. Shared Human + Agent Browsers for Real-World Workflows (Kaze)

Headless automation breaks down the moment a workflow hits strict anti-bot checks, MFA, or subjective human judgment. **Kaze** approaches the problem from the browser itself: a fast native macOS browser built on custom Chromium where agents operate in dedicated tab groups, humans can take over with one click, and the browser directly reuses the local coding agents (Claude Code, Codex, etc.) you already have configured.

## 中文实践总结

- **接口稳定性高于炫技重构**：OpenCLI 2.x 刻意冻结核心点击/输入/执行接口，因为已有模型针对 OpenCLI 做过后训练，破坏既有契约反而会伤害 Agent 成功率。
- **顺应模型先验**：写 BrowserMCP 时，即便不直接依赖 Playwright，也保持 Playwright-like 语义——大模型对这套范式的掌握远超任意自造 DSL。
- **人机协同而非强行无头化**：真实业务离不开登录态、风控与关键节点人工拍板，Kaze 通过自编译 Chromium + 标签组隔离 + 一键接管，让 Agent 和人在同一个浏览器里自然协作。

*Sources: [OpenCLI](https://opencli.build/) · [Kaze](https://kaze.build) · [BrowserMCP](https://github.com/jackwener/BrowserMCP) · X posts ([2026-11-14](https://x.com/jakevin/status/2121520350500716972), [2026-11-10](https://x.com/jakevin/status/2120089126141665704)).*
