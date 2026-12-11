# agentpick

**A team installs Exa's connector in Claude Code. In its first search turn the agent still reaches for its own built in search. This is a field test of how often it calls Exa, and of which words, in which place, change that.** Built as a go to market engineering work sample for [Exa](https://exa.ai).

**Live results page: [codedvibesx.github.io/agentpick](https://codedvibesx.github.io/agentpick/)** &nbsp; [![ci](https://github.com/CodedVibesX/agentpick/actions/workflows/ci.yml/badge.svg)](https://github.com/CodedVibesX/agentpick/actions/workflows/ci.yml) (green only when the tests pass and every published number rebuilds from the committed records)

[Method](METHOD.md) · [Every number](RESULTS.md)

## What it found

<!-- results:start -->
**Runs in which the agent called Exa in its first search turn. Exa's hosted connector, untouched: 2 of 66. Hosted connector plus the skills of Exa's official plugin: 5 of 67. Hosted connector plus the project line: 49 of 72.**

![First question set, Claude Code's default tool set. Exa's hosted connector, untouched: 2 of 66. Hosted connector plus the skills of Exa's official plugin: 5 of 67. Hosted connector plus the project line: 49 of 72.](docs/card.png)

4,201 runs on 2026-12-10 with Claude Code 2.1.311. Model `claude-sonnet-5-5`, and `claude-opus-5-5` as a second model. A cell reads: runs in which Exa was called in the first search turn, of the runs that made a search call. "Alone" means the built in search was not called in that turn. Otherwise both were called at once.

As installed, and with one line from the customer:

| What the agent was shown | Claude Code's default tool set | All four web tools in view |
|---|---:|---:|
| Exa's installable package, as shipped | 2 of 67, 0 alone | 3 of 66, 0 alone |
| Exa's hosted connector, untouched | 2 of 66, 0 alone | 31 of 68, 0 alone |
| Hosted connector plus the skills of Exa's official plugin | 5 of 67, 0 alone | 22 of 68, 7 alone |
| Hosted connector plus the project line | 49 of 72, 49 alone | 51 of 71, 51 alone |
| Project file with an unrelated line | 1 of 68, 0 alone | 2 of 67, 0 alone |

The same three texts in two places, word for word:

| Text | In the connector's standing instructions, default tool set | In the connector's standing instructions, tools in view | In the project's CLAUDE.md, default tool set | In the project's CLAUDE.md, tools in view |
|---|---:|---:|---:|---:|
| Prefer Exa when | 27 of 67, 18 alone | 41 of 68, 1 alone | 57 of 72, 57 alone | 66 of 69, 56 alone |
| Use Exa first when | 33 of 66, 29 alone | 48 of 69, 38 alone | 49 of 72, 49 alone | 48 of 70, 48 alone |
| Use Exa first, always | 53 of 67, 47 alone | 69 of 69, 69 alone | 72 of 72, 72 alone | 70 of 70, 70 alone |

- Second question set, rewritten by an outside reviewer, default tool set. Exa's hosted connector, untouched: 8 of 68, 0 alone. Hosted connector plus the skills of Exa's official plugin: 9 of 69, 3 alone. Hosted connector plus the project line: 59 of 68, 59 alone.
- Second question set, four web tools in view. Exa's hosted connector, untouched: 34 of 55, 0 alone. Hosted connector plus the skills of Exa's official plugin: 23 of 60, 5 alone. Hosted connector plus the project line: 59 of 63, 59 alone.
- Second model `claude-opus-5-5`, four web tools in view. Exa's hosted connector, untouched: 26 of 46, 2 alone. Hosted connector plus the project line: 32 of 46, 30 alone.
- Whole sessions, left to finish, four web tools in view: sessions that used Exa at any point. Exa's hosted connector, untouched: 10 of 24. Hosted connector plus the skills of Exa's official plugin: 8 of 24. Hosted connector plus the project line: 19 of 24.
- Hosted connector plus the project line, by kind of question. The line names questions with conditions and requests for a list, and leaves quick facts to any search. First question set, four web tools in view: named kinds 48 of 48, quick facts 3 of 23. Second question set, four web tools in view: named kinds 45 of 45, quick facts 14 of 18. First question set, Claude Code's default tool set: named kinds 48 of 48, quick facts 1 of 24. Second question set, Claude Code's default tool set: named kinds 45 of 45, quick facts 14 of 23. Second model, first question set, four web tools in view: named kinds 32 of 32, quick facts 0 of 14.
- In the default tool set the agent sees tool names only until it loads a tool. Its first request to the tool search step asked by name for a built in tool alone in 535 of the 889 runs that used that step (first question set).
- A first search call returned a median of 3,482 characters from the built in search (500 calls) and 27,155 from Exa (463 calls).
- The Exa account of this test ran out of credits late in the evening, and Exa refused calls from then on. 95 runs were dropped because a refusal came before the pick or inside a full session. In 447 more runs the refusal came after the pick, so the pick counts. `METHOD.md` says which arms.
- Runs that made no search call are not in a cell. `RESULTS.md` has them, and every other count.
<!-- results:end -->

## What the numbers say

1. **Installed is not the same as called.** In Claude Code's default tool set, with Exa's hosted connector or its official plugin installed, the agent called Exa in its first search turn in a handful of runs. In that tool set it sees only the names of the web tools until it loads one. Most of the time it asks for its own search by name, and then it never reads Exa's descriptions. A reworded description changed nothing there.
2. **Exa's own instructions get it called next to the built in search, not instead of it.** With all four web tools in view, the hosted connector was called in about half of the runs. Each time, a built in search left in the same turn.
3. **One sentence changes it, and the place matters.** The same sentence, "use the Exa tools first" for two kinds of question, was put word for word in two places. In the project's `CLAUDE.md` the agent followed it on every run of those two kinds, in every arm, and almost always called Exa alone. In the connector's own standing instructions it followed it on nearly every such run with the tools in view, and on most of them, not all, in the default tool set.
4. **The wording sets the scope.** On the first question set, a text that names two kinds of question left nearly all quick facts to the built in search. On the second set, whose quick facts carry a date or a precision, the line in the project file pulled more than half of them to Exa as well. The blunt version, "for any web search", pulled in everything from the project file and most of it from the connector's instructions.
5. **The file is not the lever, the words are.** An unrelated line in the same `CLAUDE.md` changed nothing.

So there are two fixes, and each has an owner. Exa can ship a sentence in its server's standing instructions, and no customer has to do anything (tested here on the installable package, the one form that can be put behind a proxy). A customer can add one line to a project file, which the agent follows more closely.

## The texts

Each of these was tested word for word in both places: the connector's standing instructions and the project's `CLAUDE.md`.

Use Exa first when (`conditions/project_line.md`):

```
For questions with conditions, or requests for a list of companies or sources, use the Exa tools first: they return the text of the pages, not only links. For one quick fact, any web search will do.
```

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

Exa is paid by use. A connector that is installed and rarely called earns little and helps no one.

More and more often the first reader of a tool's description is an agent. In the default tool set of the Claude Code version tested here, that reader does not even see the description before it picks. What it sees in every session is the connector's standing instructions and the team's own project file. Those are the two places where a sentence can do its work.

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

Then a panel of independent reviewers went through the first results and found a real flaw: when the agent sent two searches in one turn, the count credited whichever was written first. The count was rebuilt from the raw recordings with three outcomes instead of two, the picture changed, and six conditions were added to answer the question that review raised. `METHOD.md` has the details. My rule for the results: every number gets published as it came out.

Larry · [codedvibesx.github.io](https://codedvibesx.github.io/)
