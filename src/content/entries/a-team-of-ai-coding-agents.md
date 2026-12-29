---
title: "A Team of AI Coding Agents: One Manager, Four Workers, One Human"
description: "What running a manager agent and four worker agents is like: what the checks catch, what it changed about my job, and how to try it."
author: "Jon Green"
pubDate: 2026-12-28
kind: "blog"
heroImage: "/media/a-team-of-ai-coding-agents.webp"
tags: ["ai", "agents", "workflow", "testing", "claude", "conference"]
draft: false
---

One of my AI agents reviewed another's work and flagged a problem in a safety feature. The agent that owned the feature went to look and found a bigger one: the feature relied on a timestamp that production never fills in. It reported:

> My tests are correct and irrelevant … they prove the comparison logic works on an input that cannot exist.

The tests were green, and the feature could not have worked in production. We caught it before it got there.

I now build software with a team like this. A manager agent plans the work, hands it out and checks it. Four worker agents write the code. A model from a different company reviews the risky changes. I decide what to build and what ships. I've used it at work on a RAG platform for course content, a slide generator, and automatic enrollment into git teams, among other things. That code is in production, and none of it has caused a serious problem there.

Last year at Converge 2025, I gave a talk about working with one AI coding assistant: notes, task files, guides and tests, all kept in the repo. ([Here is the article about that talk](/entries/practical-workflow-for-ai-coding-assistants).) That workflow held up, but the work only moved as fast as I did. This post is about what changed when another agent started handing out the tasks and checking the results.

This year's talk, at [Converge 2026](https://itcommunity.stanford.edu/converge) on December 10, 2026, was about the team. If you'd rather watch it:

- **Walkthrough:** [14 minutes through all 15 slides and the demo](https://lnkd.in/p/geK8vDcN). It isn't the live talk; an AI voice narrates a condensed version of my script.
- **Demo run:** [the team building the demo, in three minutes](https://lnkd.in/p/gwFg7ZUq)
- **Recording:** I'll add it here once Converge posts it.
- **Session page:** [A Team of AI Coding Agents](https://itcommunity.stanford.edu/converge/2026/sessions/team-ai-coding-agents-one-manager-four-workers-one-human)
- **Slides:** [PDF, 15 slides](https://code.stanford.edu/jon.b.green/ai-agent-team-demo/-/blob/main/slides/converge-2026-light.pdf)
- **Prompts and demo:** [code.stanford.edu/jon.b.green/ai-agent-team-demo](https://code.stanford.edu/jon.b.green/ai-agent-team-demo), public and MIT licensed

## Who is on the team

The manager and workers are each an ordinary Claude Code session, started in its own folder and given a name. They talk through Claude Code's [cross-session messaging](https://code.claude.com/docs/en/cross-session-messaging), which lets any session list the others and send one a message. On one machine, the messages go through a local socket.

- **The manager** runs on Opus. It writes no application code. It plans, keeps the parts of the system in step with each other, and checks the work.
- **The four workers** run on Sonnet. Each owns one folder: the API, the website, the AI chat service or the infrastructure.
- **The reviewer** is Codex, from OpenAI. It changes no code. It answers one question about a risky change.

This is the pattern usually called orchestrator-workers; AWS and LangGraph call it a supervisor. It is different from Claude Code's experimental agent teams, where a lead session starts its own teammates. Here I start every session, and I can talk to any of them directly. I haven't tried these prompts with agent teams.

I started with two workers in September and had four by early October. They ran on Opus too, until late October. What changed was Sonnet 5.5. Run at xhigh effort, it comes close to Opus 5.5 on coding benchmarks, where Sonnet 5 was well behind, and at Anthropic's API prices it costs half as much per token. That is what made this pattern affordable enough to use well. I haven't measured cost per task, and at that effort setting the saving could be smaller than the per-token price suggests. I kept the manager on Opus for its judgment. Anthropic's launch post for Sonnet says that ["Opus 5.5 remains clearly stronger at complex, open-ended work requiring sustained judgment."](https://www.anthropic.com/claude-sonnet-5-5) That describes the manager's job. A worker's job is to write code to a clear task.

## What my job became

A piece of work still goes through the same stages: an idea, a design, a plan broken into tasks, code, tests, review and release. What changed is who does each one. Last year I did nearly all of it, with one assistant helping me on the code and the tests. Now it splits like this:

At the start, the idea is mine, and I work out the design with the manager.

In the middle, the agents take over. The manager turns the design into a plan and tasks. The workers write the code. The workers and the manager test it. The manager reviews it, and gets a second opinion from the reviewer on risky changes.

At the end, it comes back to me. I check the security and architecture myself, and I decide whether it ships.

So I work at the two ends of that sequence, deciding what to build and whether to release it, and the agents make most of the code-level decisions in between. I'm still the bottleneck, but it has moved. I used to be the person every line waited on, because I handed out every task and checked every result myself. The manager does that now, and I'm the person every release waits on. When agents manage agents, the human moves up the chain.

I no longer read every line. I do personally review the security-critical parts of every system, along with the core architecture and the patterns the rest of the code follows. I want to know for myself that the code is secure and follows best practice. Nothing goes to production without my word.

How long it takes depends on the job. Light refactoring, or a few small changes across the stack, can finish in minutes. A large feature that touches every level of the stack often takes several hours. I don't walk away for those hours. I talk with the manager throughout, about the work and the problems that come up. That keeps the build going smoothly. It's also how I stop the agents from building something overly complex, or something that doesn't quite fit what we need.

The real power is in the big jobs. I can load the team up with something complex that would have taken weeks or months before AI, then watch them collaborate and build it within a day or two. Many people have said this before, but it never stops feeling magical to me.

From September 18 to December 4, about eleven weeks, my own work came to **1,128 commits** written with the agents (1,111 without cherry-picked copies), **32 tasks** built and closed, across **10 repos**. These are counts, and commits are easy to inflate. I haven't built the same thing both ways, so I can't give you a measured speedup. It is still a pace I couldn't reach alone.

## Most of the system is checking

The manager's prompt is about 1,050 words, and most of its lines are checks. The worker's is about 700.

A worker edits only its own folder, writes a failing test before the code, and asks the manager when something is unclear. If the task itself is wrong, it says so before working around it. Two of its rules I would add to any agent's instructions:

> A skip is not a pass.

> If a result differs from what you expected, stop and report it to the manager. Never explain a mismatch away and carry on.

Every report has the same five parts:

- **Changes:** what changed, and in which files
- **Verification:** the tests it ran, with exit codes and counts
- **Spec issues:** anything wrong or missing in the task
- **Questions:** each with a recommendation, and whether it blocks the work
- **Limitations:** anything skipped, untested or uncertain

The manager doesn't take the report on trust. It re-runs the tests, and for every finished piece it introduces a defect and confirms that a test fails. I wrote in August that [a test you've never seen red is a test you haven't tested](/entries/testing-makes-ai-iteration-fast), and this is that rule applied to a team. It always does this in a separate copy. In the shared folder, a worker might edit the file in the meantime, and restoring the original would silently undo that edit.

It also works on a timer. Every 10 to 20 minutes it wakes up, reads the clock and the real state of the files, verifies finished work, gives idle workers their next task, and decides what it can. Then it writes everything down and tells me only what changed or what needs me. The prompt makes it confirm that the first check-in really arrives, because "a listed job is not a running one."

Deployments get their own step. The worker builds the deployment plan without running it. The manager reads what will be added, removed or replaced, then replies EXECUTE and names that exact plan. If the plan changes, approval starts over. The manager's approval doesn't replace mine. Production still needs my word.

### The reviewer needs a narrow question

The review that found the timestamp produced nine findings. Two were real and seven didn't hold up. Part of that was my fault, because my question was too broad. Each review now asks one question about one risk and returns at most eight findings, each with a file, a line and an input that fails. The manager checks every one before anyone acts on it. The second company matters because its model has different blind spots.

### What none of them asked

Before one release, I asked the manager whether anyone had tested an upgrade of a system that already had data in it. Its notes record the answer:

> HONEST ANSWER: NO real upgrade test.

So we rehearsed the upgrade on a copy, and the rehearsal turned up a real bug. A script could report that an up-to-date database had never been upgraded at all. No agent had raised it. The team checks what it thinks to check. My job is to ask about what it didn't.

The manager can be wrong too, so the catches go both ways. When I asked nine of my agent sessions, they described workers catching the manager 12 times and the manager catching workers 6 times. Those are the agents' own accounts, not an audit.

## Keeping context small

Every step an agent takes re-reads its whole conversation. When I measured my own sessions, re-reading was about 98% of all the tokens. What the agents wrote was a fraction of one percent. So I made the conversations shorter. Sessions used to run to about 967,000 tokens. The manager now compacts at 500,000 and the workers at 300,000.

| | Oct 8-15 | Nov 30 - Dec 4 |
|---|---:|---:|
| Average tokens re-read per step | 497,000 | 216,000 |
| Steps above 400,000 tokens | 59% | 4% |
| Steps | 8,473 | 19,969 |
| Total tokens re-read | 4.2 billion | 4.3 billion |
| Total tokens written | 8.4 million | 19.3 million |

In the later sessions, the agents wrote more than twice as many tokens and reread about the same amount. The work was different and I'd switched the workers to Sonnet, so I can't say how much of that came from compacting earlier.

After one compaction, a worker had to piece together what it had finished from its notes and transcript. I think the messages between the manager and a worker help too, because the two compact at different times. If either loses a detail, the other may still have it. A reply can state it directly or give enough context to recover it. I haven't noticed any reduction in quality.

## Before you try it

Sometimes one assistant is better. Anthropic's write-up of its own multi-agent research system says that ["most coding tasks involve fewer truly parallelizable tasks than research …"](https://www.anthropic.com/research/multi-agent-research-system) A team also has costs that a single assistant doesn't. A wrong direction gets multiplied: after one bad evening I told the manager, "I don't want you three working on the wrong thing for hours like last night." And decisions pile up at the top. One round of planning produced 57 decisions for me. The manager's own note says that was too many, and it had them boiled down to a few.

I'd use a team when all of these are true:

- the work has several parts, with a written contract between them
- it runs for a long time
- the tests can fail
- you have time to be the gate

Otherwise, one assistant is the better tool. If you do want a team, add the reviewer first. Keep your one assistant, and have a model from another company review its risky changes, one question at a time. Add the manager and workers after that. Give each worker a folder, and write down the contract between them.

## Try it on the demo

The demo is a small game, a two-player, turn-based monster battle. It's a good test because it has three parts that have to agree with each other, the same shape as a real application:

- **API:** the game server and its rules.
- **Infrastructure:** the Docker setup that runs the server, plus a bot to play against.
- **UI:** the client you play in.

Each part gets its own worker, and the manager coordinates all three. It defines the contract they share, hands out the tasks and re-runs each worker's tests.

I recorded two runs. In the first, the team built the battle with a terminal client in about 70 minutes. In the second, it added a graphical client in about three and a half hours. You can [watch both in a three-minute video](https://lnkd.in/p/gwFg7ZUq), sped up and captioned.

To run it yourself, start with the [`main` branch](https://code.stanford.edu/jon.b.green/ai-agent-team-demo/-/tree/main), which has the tasks, a stub server and the prompts. [`manager.md`](https://code.stanford.edu/jon.b.green/ai-agent-team-demo/-/blob/main/prompts/manager.md) and [`worker.md`](https://code.stanford.edu/jon.b.green/ai-agent-team-demo/-/blob/main/prompts/worker.md) have nothing to fill in; the manager works out the team from the folders and the running sessions. The same folder has the short prompts I paste every day, and a second pair of manager and worker prompts for local-only work, where nothing gets deployed or pushed and every change gets more checking.

Open four terminals at the repo root, one for the manager and three for workers:

```bash
# The manager
claude -n manager --model claude-opus-5-5 --autocompact 500k --permission-mode auto \
  --append-system-prompt "$(cat prompts/manager.md)"

# One worker (ui and infra are the same, in their own folders)
cd api && claude -n api --model claude-sonnet-5-5 --autocompact 300k --permission-mode auto \
  --append-system-prompt "$(cat ../prompts/worker.md)"
```

Don't mix sessions that bypass permission prompts with sessions that don't, because by default the messages between them are held until you approve them. Start the workers first and give each one a line, such as "You're the api worker; wait for the manager's brief." Then type the goal into the manager, including what it's allowed to deploy:

> The goal is the battle in `todo/` (#002-#004). Local Docker on this laptop is freely deployable; there is no production. Don't commit anything.

The [`demo` branch](https://code.stanford.edu/jon.b.green/ai-agent-team-demo/-/tree/demo) has what my team built, with the manager's plan and [final report](https://code.stanford.edu/jon.b.green/ai-agent-team-demo/-/blob/demo/docs/final-report.md), including what didn't go to plan.

## Where this leaves me

Last year's slides ended with the developer's job moving toward review, testing and system design. A year later, that is my job.

I used to hand out every task and check what came back. Now I work out the design with the manager, and it turns that design into tasks. I stay in touch while the workers build. If the design gets more complicated than the job calls for, I can step in while it's still being built. I read the security-critical code and check the architecture myself before I decide whether to ship.

Before one release I asked the manager whether anyone had tried an upgrade with data already in the system. Nobody had. We tried it on a copy and found that a script could report that an up-to-date database had never been upgraded. The manager can rerun the tests and make sure they fail when they should. I still have to look at the release and ask what we haven't tried.

I'd start with a reviewer. Give it one risky change and ask one question. You can see what comes back while you're still working with one assistant.

Strong models plan and check. A capable model writes the code. Tests and a second opinion keep it honest. You decide what to build and what ships. You're not out of the loop. You've moved up the chain.

- [The prompts and demo repo](https://code.stanford.edu/jon.b.green/ai-agent-team-demo)
- [The walkthrough video](https://lnkd.in/p/geK8vDcN) covers all the slides in 14 minutes, narrated by an AI voice.
- [The demo video](https://lnkd.in/p/gwFg7ZUq) shows the team building the game in three minutes.
