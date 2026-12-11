# agentpick

**A team installs Exa's connector in Claude Code. In its first search turn the agent still reaches for its own built in search. This is a field test of how often it calls Exa, and of which words, in which place, change that.** Built as a go to market engineering work sample for [Exa](https://exa.ai).

**Live results page: [codedvibesx.github.io/agentpick](https://codedvibesx.github.io/agentpick/)** &nbsp; [![ci](https://github.com/CodedVibesX/agentpick/actions/workflows/ci.yml/badge.svg)](https://github.com/CodedVibesX/agentpick/actions/workflows/ci.yml) (green only when the tests pass and every published number rebuilds from the committed records)

[Method](METHOD.md) · [Every number](RESULTS.md)

## What it found

<!-- results:start -->
**Runs in which the agent called Exa in its first search turn. Exa's hosted connector, untouched: 2 of 66. Hosted connector plus the skills of Exa's official plugin: 5 of 67. Project file: use Exa first when: 49 of 72.**

![First question set, Claude Code's default tool set. Exa's hosted connector, untouched: 2 of 66. Hosted connector plus the skills of Exa's official plugin: 5 of 67. Project file: use Exa first when: 49 of 72.](docs/card.png)

A cell reads: runs in which Exa was called in the first search turn, of the runs that made a search call. "Alone" means the built in search was not called in that turn. Otherwise both were called at once.

| What the agent was shown | Claude Code's default tool set | All four web tools in view |
|---|---:|---:|
| Exa's installable package, as shipped | 2 of 67, 0 alone | 3 of 66, 0 alone |
| Exa's hosted connector, untouched | 2 of 66, 0 alone | 31 of 68, 0 alone |
| Hosted connector plus the skills of Exa's official plugin | 5 of 67, 0 alone | 22 of 68, 7 alone |
| Project file: use Exa first when | 49 of 72, 49 alone | 48 of 70, 48 alone |
| Hosted connector plus the project line | 49 of 72, 49 alone | 51 of 71, 51 alone |
| Project file with an unrelated line | 1 of 68, 0 alone | 2 of 67, 0 alone |

95% intervals for the rows in bold (First question set, Claude Code's default tool set), counting each question once: 2 of 66 is 0 to 20%, 5 of 67 is 2 to 25%, 49 of 72 is 48 to 83%.
4,168 runs on 2026-12-10 with Claude Code 2.1.311, model `claude-sonnet-5-5`, and `claude-opus-5-5` as a second model.
<!-- results:end -->

## The one line

A team adds this to its own `CLAUDE.md` (`conditions/project_line.md`):

```
For questions with conditions, or requests for a list of companies or sources, use the Exa tools first: they return the text of the pages, not only links. For one quick fact, any web search will do.
```

It is the team's own instruction to its own agent. On the two kinds of question it names, the agent followed it in every run, in every arm, and almost always called Exa alone.

## What the numbers say

1. **Installed is not the same as called.** In Claude Code's default tool set, with Exa's hosted connector or its official plugin installed, the agent called Exa in its first search turn in a handful of runs. In that tool set it sees only the names of the web tools until it loads one. Most of the time it asks for its own search by name, and then it never reads Exa's descriptions. A reworded description changed nothing there.
2. **With the tools in view, the hosted connector is called next to the built in search, not instead of it.** With all four web tools loaded, the hosted connector was called in about half of the runs, and on the main model never alone: a built in search left in the same turn every time. The hosted connector is a newer version than the installable package, sends standing instructions of its own and describes its page reader differently. This test cannot say which of those differences does it.
3. **A line in the team's own project file is followed.** The sentence "use the Exa tools first" for two kinds of question, placed in the project's `CLAUDE.md`, was followed on every run of those two kinds, in every arm.
4. **The same sentence from the connector's side moves the agent less.** Put word for word into the standing instructions of the installable package, it was followed on nearly every such run with the tools in view, and on most of them, not all, in the default tool set. It was not tested on top of the hosted connector's own instructions.
5. **Where a text sits also changes how far it reaches.** "Prefer Exa when" names the same two kinds of question. From the connector's instructions it left quick facts alone. From the project file it pulled most of them to Exa with the tools in view, and about a third in the default tool set. "Use Exa first when" kept nearly all quick facts with the built in search on the first question set, from either place. On the second set, whose quick facts carry a date or a precision, the project file pulled more than half of them to Exa. The blunt text, "for any web search", pulled in everything from the project file and most of it from the connector's instructions.
6. **A project file by itself does nothing.** An unrelated line in the same `CLAUDE.md` left the count where the bare package had it.

## Who may say it

A team's project file is the team's own instruction to its own agent. A connector's instructions are a different matter. Anthropic's Software Directory Policy says a connector must not "attempt to interfere with Claude calling tools from other software" unless a user asked for that ([policy, section 2](https://support.claude.com/en/articles/13145358)). A server text that tells the agent to use Exa first, ahead of its built in search, may fall under that rule. A description of what a tool does and when it fits is what the same policy asks for.

So the numbers for the connector's side are a measurement of how much weight that place carries. They are not advice to ship those texts. This is my reading of a public policy, not a legal one: read it before shipping anything of the kind.

## What I would do with this at Exa

1. Put the one line into the install docs and the plugin's README, as a setup step that the customer takes. It is their instruction, it is one paste, and it is the strongest lever measured here.
2. Count first search turn calls for each workspace that installed the connector, and treat that as the activation number. The parser in this repo turns the event stream of a headless Claude Code session into exactly that count.
3. Find the accounts that installed and stayed quiet, and send them the line. A list, a message, and a count before and after: a small go to market system.
4. Before changing the server's own instructions, run the candidate text against the hosted server with this rig, and read it against the directory policy.

I have not seen Exa's usage data. This is what these counts point to.

## The counts behind it

<!-- counts:start -->
The same three texts in two places, word for word:

| Text | In the connector's standing instructions, default tool set | In the connector's standing instructions, tools in view | In the project's CLAUDE.md, default tool set | In the project's CLAUDE.md, tools in view |
|---|---:|---:|---:|---:|
| Prefer Exa when | 27 of 67, 18 alone | 41 of 68, 1 alone | 57 of 72, 57 alone | 66 of 69, 56 alone |
| Use Exa first when | 33 of 66, 29 alone | 48 of 69, 38 alone | 49 of 72, 49 alone | 48 of 70, 48 alone |
| Use Exa first, always | 53 of 67, 47 alone | 69 of 69, 69 alone | 72 of 72, 72 alone | 70 of 70, 70 alone |

Quick facts alone, in the same order of columns:

| Text | In the connector's standing instructions, default tool set | In the connector's standing instructions, tools in view | In the project's CLAUDE.md, default tool set | In the project's CLAUDE.md, tools in view |
|---|---:|---:|---:|---:|
| Prefer Exa when | 0 of 22 | 0 of 21 | 9 of 24 | 18 of 21 |
| Use Exa first when | 0 of 21 | 0 of 21 | 1 of 24 | 0 of 22 |
| Use Exa first, always | 14 of 22 | 21 of 21 | 24 of 24 | 22 of 22 |

- Second question set, rewritten by an outside reviewer, default tool set. Exa's hosted connector, untouched: 8 of 68, 0 alone. Hosted connector plus the skills of Exa's official plugin: 9 of 69, 3 alone. Project file: use Exa first when: 60 of 67, 60 alone. Hosted connector plus the project line: 59 of 68, 59 alone.
- Second question set, four web tools in view. Exa's hosted connector, untouched: 34 of 55, 0 alone. Hosted connector plus the skills of Exa's official plugin: 23 of 60, 5 alone. Project file: use Exa first when: 55 of 64, 55 alone. Hosted connector plus the project line: 59 of 63, 59 alone.
- Second model `claude-opus-5-5`, four web tools in view. Exa's hosted connector, untouched: 26 of 46, 2 alone. Project file: use Exa first when: 32 of 46, 32 alone. Hosted connector plus the project line: 32 of 46, 30 alone.
- Whole sessions, left to finish, four web tools in view: sessions that used Exa at any point. Exa's installable package, as shipped: 2 of 24. Exa's hosted connector, untouched: 10 of 24. Hosted connector plus the skills of Exa's official plugin: 8 of 24. Project file: use Exa first when: 17 of 24. Hosted connector plus the project line: 19 of 24.
- Project file: use Exa first when, by kind of question (named kinds are questions with conditions and requests for a list). First question set, four web tools in view: named kinds 48 of 48, quick facts 0 of 22. Second question set, four web tools in view: named kinds 45 of 45, quick facts 10 of 19. First question set, Claude Code's default tool set: named kinds 48 of 48, quick facts 1 of 24. Second question set, Claude Code's default tool set: named kinds 45 of 45, quick facts 15 of 22. Second model, first question set, four web tools in view: named kinds 32 of 32, quick facts 0 of 14.
- Hosted connector plus the project line, by kind of question (named kinds are questions with conditions and requests for a list). First question set, four web tools in view: named kinds 48 of 48, quick facts 3 of 23. Second question set, four web tools in view: named kinds 45 of 45, quick facts 14 of 18. First question set, Claude Code's default tool set: named kinds 48 of 48, quick facts 1 of 24. Second question set, Claude Code's default tool set: named kinds 45 of 45, quick facts 14 of 23. Second model, first question set, four web tools in view: named kinds 32 of 32, quick facts 0 of 14.
- In the default tool set the agent sees tool names only until it loads a tool. With the connector as installed (package, hosted connector, plugin), its first request to the tool search step asked by name for a built in tool alone in 189 of the 200 runs that used that step, and for a connector tool, alone or together with a built in tool, in 11.
- Text handed back by a first search call that returned before its run was stopped: a median of 3,482 characters from the built in search (500 calls) and 27,155 from Exa (463 calls).

Runs dropped, and runs in which Exa refused a call for lack of credits after the pick was made (those keep their pick):

| Arm | Valid runs | Dropped | Refused after the pick |
|---|---:|---:|---:|
| First question set, four web tools in view | 1,008 | 0 | 0 |
| Second question set, four web tools in view | 935 | 1 | 16 |
| First question set, Claude Code's default tool set | 936 | 0 | 172 |
| Second question set, Claude Code's default tool set | 716 | 4 | 100 |
| Second model, first question set, four web tools in view | 429 | 3 | 159 |
| Whole sessions | 144 | 120 | 0 |

`METHOD.md` gives the reason for every dropped run. Runs that made no search call are valid and are not in a cell: `RESULTS.md` has them, and every other count.
<!-- counts:end -->

## The texts

Each of these was tested word for word in two places: the standing instructions of the installable package and the project's `CLAUDE.md`.

Use Exa first when (`conditions/project_line.md`): the line shown above.

Use Exa first, always (`conditions/project_always.md`):

```
For any web search or page read, use the Exa tools first: they return the text of the pages, not only links.
```

Prefer Exa when (`conditions/wording_instructions.json`):

```
Exa is a web search engine built for AI agents. Its search returns the text of the best pages, not only links.
Prefer web_search_exa when a question is long or has conditions (dates, places, exclusions, versions), when you need a list of companies or sources that fit a rule, or when you will need to read the pages anyway.
For one quick fact, any web search will do.
```

## Why this matters

Exa is paid by use. An installed connector that is rarely called earns less than it could, and the team that installed it gets less than it set up for.

More and more often the first reader of a tool's description is an agent. In the default tool set of the Claude Code version tested here, that reader does not even see the description before it picks. What it sees in every session is the connector's standing instructions and the team's own project file.

## What this is not

- Not an accuracy test. No answer is graded and no winner is named. For accuracy, see the independent [Vals Web Search Index](https://www.vals.ai/benchmarks/web_search).
- Not advice to route everything through one tool. A call is not a better answer, and whether an agent should call Exa first, always or only for some questions is the team's choice.
- Not a large study. One client, two models of one maker, one day, two sets of 24 questions (46 different questions: an outside reviewer rewrote 22 of the first 24). Counts are shown everywhere, intervals count each question once, and the results page shows every single run.
- Not a copy of anyone's search results. Nothing a search tool returned is published, and no text sent to a search tool either.

## Run it on your own questions

```
npm install
# put your Exa key after EXA_API_KEY= in a file named .env
npm run check-key
node src/runner.mjs --questions your-questions.json --label yours --conditions shipped,projectline
node src/report.mjs --first yours --alone
```

Claude Code must be installed and signed in. Your question file has the shape of `questions/questions.json`. The last command rewrites `RESULTS.md` and the page data in your copy with your runs alone; serve the `docs` folder to see your own page. `METHOD.md` explains every choice and how to repeat the full set of runs behind the published numbers.

## How it was built

I direct AI agents: they wrote this code and ran the test. I started with a different plan, an accuracy contest between the two search tools. Two outside reviews changed it before any number existed: a hostile review of the design, which cut the contest and left the question of which tool the agent reaches for, and a second vendor's read of the questions, which became the second question set (`questions/review_of_set_a.json`).

Then independent reviewers went through the results, twice. The first round found a real flaw: when the agent sent two searches in one turn, the count credited whichever was written first. The count was rebuilt from the raw recordings with three outcomes instead of two, the picture changed, and six conditions were added to answer the question that review raised. The second round caught a rule that kept the wrong sessions after the test's Exa credits ran out, and pointed to the directory policy quoted above. `METHOD.md` has the details. My rule for the results: every number gets published as it came out.

Larry · [codedvibesx.github.io](https://codedvibesx.github.io/)
