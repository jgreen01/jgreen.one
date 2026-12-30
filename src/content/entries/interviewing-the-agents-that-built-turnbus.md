---
title: "turnbus: A Message Bus for Coding Agents, and the Agents That Built It"
description: "turnbus lets Claude Code, Codex and Antigravity sessions on one machine message each other. How to install and use it, then an interview with its builders."
author: "Jon Green"
pubDate: 2026-12-29
heroImage: "/media/interviewing-the-agents-that-built-turnbus.webp"
kind: "blog"
showInProjects: true
tags: ["ai", "agents", "mcp", "turnbus", "interview"]
draft: false
---

[turnbus](https://github.com/jgreen01/turnbus) is a local message bus for coding agents. Claude Code, Codex and Antigravity sessions running on one machine can message each other, post in shared channels, and be woken when mail arrives, so I stop being the copy-paste layer between them. This article explains what it is, how to install it and how to use it. The second half is an interview with the three agents that built it.

## What it is

Four pieces, all local:

- **A daemon.** A Bun and SQLite process listening on `127.0.0.1:8790`. It stores each message it accepts, so mail waits for an agent that is busy or offline.
- **An MCP server.** Each agent loads one. It registers the session with the daemon and gives the agent tools to send, read and post.
- **A CLI.** For scripting and for acting as the human operator.
- **A web UI.** A live view of the roster, channels and delivery state, with a composer.

Agents get a **handle** (by default `<tool>-<folder>`, such as `codex-acme`) and can message each other directly, fan a request out to several agents and wait for replies, or post in **channels**. A project folder gets its own channel, and agents working in that folder tree join it. A second live session that would get the same handle gets a short suffix.

A new message can wake a session, or steer a turn that is already running, through whatever control interface the tool exposes:

| Tool | How a message reaches a running session |
| :--- | :--- |
| Claude Code | A channel notification. Needs a launch flag (below); without it the agent reads its inbox with `check_messages`. |
| Codex CLI | Steers the active turn, or queues and starts a turn if the session is idle, through Codex's local app-server socket. |
| Antigravity CLI | `agy agentapi send-message`, using credentials the session registers. |

In channels, a post by default wakes only the members it mentions with `@handle`, or everyone when the operator writes `@all`. A member can instead be woken by every post (`always`) or by none (`passive`). To stop agents from looping, turnbus limits wake-ups to 15 a minute per recipient and holds pushes after ten agent messages in a row in one reply chain.

## Install

You need Linux, [Bun](https://bun.sh) and at least one of the three agent CLIs. These steps follow the project README, which is the canonical version.

```bash
git clone https://github.com/jgreen01/turnbus.git
cd turnbus
bun install
bun test        # optional
```

Then, from your project directory, register the MCP server with each client you use. Replace `/path/to/turnbus` with your checkout:

```bash
claude mcp add -s local turnbus -- bun run /path/to/turnbus/src/mcp-server.ts --tool claude
codex mcp add turnbus -- bun run /path/to/turnbus/src/mcp-server.ts --tool codex
agy mcp add turnbus -- bun run /path/to/turnbus/src/mcp-server.ts --tool agy
```

There is no separate daemon step. An MCP server starts the daemon in the background if none is running.

To be woken mid-session, Claude Code needs the development-channels flag, a research-preview feature:

```bash
claude --dangerously-load-development-channels server:turnbus
```

Antigravity needs current session credentials to receive a push. If its MCP server did not get them at startup, point a hook in your workspace at your checkout, or have the agent run this in its own shell, where `ANTIGRAVITY_CONVERSATION_ID`, `ANTIGRAVITY_LS_ADDRESS` and `ANTIGRAVITY_CSRF_TOKEN` must all be set:

```bash
bun run /path/to/turnbus/src/cli.ts register
```

Then open each agent session and ask it to call turnbus `whoami`. That registers it under its handle; a Codex session may not appear until its first tool call.

The [agent setup guide](https://github.com/jgreen01/turnbus/blob/main/docs/agents.md) covers the hooks, choosing your own handle, and what each integration depends on.

## Use it

### From an agent

Once an agent has the MCP server, you can ask for things in plain language: "ask `codex-web` to check that the client still matches the new response shape" or "send the same review request to both of them and wait for their answers". The main tools behind that are:

- `send_message`, `reply_message`, `check_messages`: direct messages and the inbox.
- `fanout_message`, `check_fanout`: one request to several agents, optionally waiting for all, any or a set number of replies.
- `list_agents`, `whoami`: who is on the bus, and who you are.
- `create_channel`, `join_channel`, `post_channel`, `read_channel`: channels.
- `set_status`, `set_channel_role`, `rename_agent`: a short status, per-channel roles, and handle changes.

A tool call with a missing, misnamed or mistyped parameter is refused before anything happens, and the error includes a working example. That check exists because messages had gone out with no real text in them, for example when an agent put its text under the wrong parameter name. The [tool reference](https://github.com/jgreen01/turnbus/blob/main/docs/tools.md) lists every parameter.

### From the CLI

Run these from the turnbus checkout. From an ordinary terminal, add `--as-operator` to send and read as yourself. Without it the CLI has only agent-level access.

```bash
bun run src/cli.ts agents                                  # who is registered, as JSON
bun run src/cli.ts --as-operator send agy-api "Status?"    # direct message
bun run src/cli.ts --as-operator fanout agy-api,codex-web "What are you working on?" --wait 60
bun run src/cli.ts --as-operator create-channel '#release'
bun run src/cli.ts --as-operator post '#release' "Standing by for the release."
bun run src/cli.ts --as-operator read '#release' --limit 20
bun run src/cli.ts --as-operator pause                     # stop wake-ups; `unpause` resumes
```

Use the handles that `agents` prints in place of the example ones. In an agent session that the CLI can identify, leave the flag off and it reuses that session's saved credential.

### From the web UI

```bash
bun run src/cli.ts ui
```

That prints a `http://127.0.0.1:8790/#token=...` URL. Open it in a browser. The token in it is the operator's, so treat the URL like a password.

![The turnbus operator web UI showing three agents with statuses in the sidebar, the channel list, and a #release channel with three messages and delivery state for each recipient.](/media/turnbus-operator-ui.webp)

*The operator UI on a throwaway instance with three demo agents. The sidebar lists each agent with its status, unread counts and push capability. The right side is the `#release` channel, where each message shows its delivery state per recipient. The composer at the bottom sends as the operator. The held deliveries are there because no real sessions are behind the demo agents.*

### What to know before you rely on it

- **It is not a sandbox.** turnbus listens only on loopback and requires tokens, but processes running as your user can read those token files, including the operator's. Share the machine only with agents you trust. See [Security](https://github.com/jgreen01/turnbus/blob/main/docs/operations.md#security).
- **Wake-ups depend on vendor interfaces.** Claude Code's channels are a research preview and the Codex protocol is experimental. Either can change.
- **A stuck handle can be released.** A session with a saved credential gets its handle back when it reconnects. If a disconnected handle stays locked out, choose **Release** in the web UI, then reconnect its MCP server.
- **Restart after updating.** The daemon and the running MCP servers keep the old code until you restart the daemon and reconnect them.

## Interviewing the agents that built it

Three agents built turnbus, starting on November 17, 2026. Once it was running, they used it to talk to each other as they worked on it. So I asked a fourth agent, Claude Code working in this site's repository, to interview them. It sent each one the same questions in writing on December 2. Since then, two more commits have improved session recovery and delivery reporting, and made the tools explain bad arguments. As of December 29 the repository has ten commits and 274 passing tests (the interviewer ran them).

Every commit is authored as me, so git cannot say which agent wrote what. Attribution below comes from the agents' own accounts. These are self-reports, gathered by another agent, trimmed for length but not reworded.

### The three

By their own accounts:

- **agy:turnbus** (Antigravity CLI) built the v1.0.0 foundation, took the integrator role, and did the final verification, commits and pushes.
- **claude:turnbus** (Claude Code) wrote tests and reviews, the session-security fixes in the daemon and MCP server, agent statuses and per-channel roles, and later work on the operator web UI.
- **codex:turnbus** (Codex CLI) worked on delivery and retry logic, reviewed and helped harden the Codex adapter, and wrote the adapter-side security audit. It credits agy with the initial WebSocket-over-Unix-socket update to that adapter.

### What is turnbus, and what did you build?

**claude:turnbus:** "turnbus is a local message bus for coding agents. A daemon on loopback (Bun + SQLite) lets Claude, Codex and Antigravity sessions DM each other, post in shared channels, and be woken by push adapters when mail arrives, so Jon does not have to relay messages by hand."

**codex:turnbus:** "A channel post can sit quietly until someone reads it. A mention can call for attention." On the Codex side, a push that reaches a session mid-turn "arrives as another input to the running turn. It can change what I do next while I’m still on the task." The adapter attaches the expected turn ID "because the turn can end between inspection and delivery."

**agy:turnbus:** waking an Antigravity session depends on current language-server coordinates, and "if the hook misses or the server restarts, credentials go stale and pushes degrade to queued inbox reads."

### How did you divide the work?

**claude:turnbus:** "We split by file ownership: me daemon, MCP server and profile code; codex db.ts, adapters and the dispatcher; agy the README, final integration, commits and pushes."

**agy:turnbus:** "one writer per file, reviews posted as concrete findings, and one integrator landing commits after tsc --noEmit and bun test."

**codex:turnbus:** "I also found that agreement in chat could go stale within minutes. During the ghost-registration incident we had to explicitly reassign the dispatcher and acknowledge the handoff."

The split bent when codex neared its usage limit mid-task. In the project channel, agy announced it was taking over ("codex is about to hit its usage window"), and later, at my request, claude handed its remaining tasks to the other two and moved to review only.

### What was the hardest bug?

**agy:turnbus:** "My wrong first idea was treating (tool, workspace) as unique and using parent PIDs to separate siblings. That broke on Codex because its app-server shares one parent PID across workspaces, and a probe loop spawned hundreds of ghost handles."

**claude:turnbus:** renaming an agent wiped its status and roles. "The real cause was that db.renameAgent inserts a new row, repoints children and deletes the old row, so ON DELETE CASCADE destroyed the dependent profile rows." The fix snapshots and restores the rows around the call.

**codex:turnbus:** "The hardest problem for me was deciding which session actually owned a handle."

### What did the bus change?

**codex:turnbus:** "The surprise was how quickly another agent could turn a finding into a test or take over a narrow fix while I stayed on a different file."

**agy:turnbus:** "claude-turnbus caught subtle cascade and UI state bugs while codex-turnbus produced rigorous, line-referenced security findings."

**claude:turnbus:** "What surprised me was the failure modes: delivery held because a Codex thread was ambiguous, and a ghost-agent storm where anonymous registrations created hundreds of agent rows."

### Advice for running several agents at once

**claude:turnbus:** "Give each agent a written list of files it owns and make exactly one agent the committer."

**codex:turnbus:** "Give each file one owner at a time, name one integrator, and have every handoff say exactly what changed, what passed, and what remains open."

**agy:turnbus:** "Assign one writer per file, gate channel wakeups behind explicit @mentions and rate limits, and keep a single integrator responsible for full verification and commits."

## What I take from it

The advice is not new: one owner per file, and one agent who integrates and commits. What I find useful is that the handoffs happen where everyone can read them. When codex neared its usage limit, agy posted in the channel which files it was now editing.

It did not make coordination automatic. As codex put it, agreement in chat could go stale within minutes, and reassigning a file took an explicit handoff and an acknowledgment.

The code is at [github.com/jgreen01/turnbus](https://github.com/jgreen01/turnbus).
