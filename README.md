# agentpick

**A team installs Exa's connector in Claude Code. The agent still calls its own built in search first. This is a field test of how often that happens, and of what changes it.**

[Live results page](https://codedvibesx.github.io/agentpick/) · [Method](METHOD.md) · [Every number](RESULTS.md)

## What it found

<!-- results:start -->
![Exa's installable package, as shipped: Exa first in 0 of 66 runs that searched. Hosted connector plus the skills of Exa's official plugin: Exa first in 10 of 68 runs that searched. Package plus one line in the project's CLAUDE.md: Exa first in 48 of 70 runs that searched.](docs/card.png)

2328 runs on 2026-12-10 with Claude Code 2.1.311. Model `claude-sonnet-5-5`, and `claude-opus-5-5` as a second model. Each cell is "Exa called first, of the runs that made a search call", except the last column.

| What the agent was shown | First question set, four web tools | Second question set, four web tools | First set, default tool set | Second set, default tool set | Second model, first set | Whole sessions that used Exa at all |
|---|---:|---:|---:|---:|---:|---:|
| Exa's installable package, as shipped | 0 of 66 | 0 of 57 | 0 of 67 | 0 of 71 | 6 of 46 | 2 of 24 |
| Exa's hosted connector, untouched | 1 of 68 | 3 of 55 | 0 of 66 | 1 of 68 | 6 of 46 | 10 of 24 |
| Hosted connector plus the skills of Exa's official plugin | 10 of 68 | 12 of 60 | 1 of 67 | 3 of 69 | not run | 8 of 24 |
| Plain neutral wording | 0 of 66 | 0 of 57 | 0 of 66 | not run | not run | not run |
| One line with Exa's name | 0 of 66 | 0 of 59 | not run | not run | not run | not run |
| A description that says when to use it | 6 of 66 | 2 of 58 | 0 of 67 | not run | not run | not run |
| Package plus standing instructions that say when | 16 of 68 | 28 of 55 | 25 of 67 | 29 of 72 | 25 of 46 | 17 of 24 |
| Package plus one line in the project's CLAUDE.md | 48 of 70 | 55 of 64 | 49 of 72 | 60 of 67 | 32 of 46 | 17 of 24 |

- The project line names two kinds of question. On those, in the first column, Exa came first in 48 of 48 runs. On quick facts, which the line leaves to any search, in 0 of 22.
- In the default tool set the agent sees tool names only until it loads a tool. Its first request to the tool search step asked for a built in tool alone, by name, in 385 of the 472 runs that used that step (first question set).
- The first search call returned a median of 3451 characters from the built in tool and 27527 from Exa.
<!-- results:end -->

## Why this matters

Exa is paid by use. A connector that is installed and rarely called earns little and helps no one.

More and more often the first reader of a tool's description is an agent. In the default tool set of the Claude Code version tested here, that reader does not even see the description before it picks: web tools sit behind a tool search step, and the agent sees their names only. What it sees in every session is the connector's standing instructions and the team's own project file.

So the table reads as a ladder. The connector as it ships was almost never called first. Exa's official plugin, which lists skills that say when to use Exa, helped a little when the tools were in view and not in the default tool set. Rewording the description did little. Standing instructions that say when to use it did more. One line in the customer's project file did the most, and only for the kinds of question the line names.

The last column is the one a business paid by use cares about: with the session left to finish, how often did the agent use Exa at all? It is a small sample, one session per question, and it points the same way as the first call.

## The two texts worth copying

One line for a customer's `CLAUDE.md` (`conditions/project_line.md`):

```
For questions with conditions, or requests for a list of companies or sources, use the Exa tools first: they return the text of the pages, not only links. For one quick fact, any web search will do.
```

Standing instructions a connector can return when a client connects (`conditions/wording_instructions.json`):

```
Exa is a web search engine built for AI agents. Its search returns the text of the best pages, not only links.
Prefer web_search_exa when a question is long or has conditions (dates, places, exclusions, versions), when you need a list of companies or sources that fit a rule, or when you will need to read the pages anyway.
For one quick fact, any web search will do.
```

Both say when Exa is the better pick and when it is not. Neither says "always".

## What this is not

- Not an accuracy test. No answer is graded and no winner is named. For accuracy, see the independent [Vals Web Search Index](https://www.vals.ai/benchmarks/web_search).
- Not a large study. One client, two models of one family, one day, 46 different questions in two sets of 24. Counts are shown everywhere, intervals are by question, and the results page shows every single run.
- Not a copy of anyone's search results. Nothing a search tool returned is published.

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

I direct AI agents: they wrote this code and ran the test. I started with a different plan, an accuracy contest between the two search tools. Two outside reviews changed it before any number existed: a hostile review of the design, which cut the contest and left the question of which tool the agent reaches for, and a second vendor's read of the questions, which became the second question set (`questions/review_of_set_a.json`). My rule for the results: every number gets published as it came out.

Larry · [codedvibesx.github.io](https://codedvibesx.github.io/)
