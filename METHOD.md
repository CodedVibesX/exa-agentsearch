# Method

## The question

A team installs a search connector for its coding agent. The agent already has a web search tool of its own. Which one does it call first? And which small change moves that: the connector's wording, the connector's standing instructions, or one line in the team's own project file?

This matters to anyone who sells a tool by usage. If the agent does not call the tool, the customer has installed it and gets nothing from it.

## The setup

- **Agent.** Claude Code, run headless with `claude -p`. One fresh session per question, so nothing carries over from one question to the next. The question is the whole prompt. The system prompt is Claude Code's own.
- **Clean room.** Each session starts in an empty folder with `--setting-sources local --strict-mcp-config`, so no personal settings, memory files, plugins or other connectors are loaded.
- **Built in side.** Claude Code's `WebSearch` and `WebFetch`, unchanged.
- **Exa side.** Exa's connector with its two default tools, `web_search_exa` and `web_fetch_exa`. Two forms are tested: the installable package `exa-mcp-server` at the version pinned in `package.json`, and Exa's hosted server at `https://mcp.exa.ai/mcp`, asked for the same two tools through its own `tools` setting in the address. No text of the hosted server is changed.
- **Nothing else can reach the web.** In the main test `--tools WebSearch,WebFetch` removes the shell, the file tools and the helper agents.

## The conditions

Each condition changes one thing the agent is shown. Search behavior, parameters and results are Exa's own in every condition. A small proxy (`src/proxy.mjs`) sits in front of the installable package and passes every message through untouched, except for the texts listed here. The files are in `conditions/`.

| Id | What the agent is shown | Who wrote the text |
|---|---|---|
| `shipped` | The installable package as it comes: Exa's names and descriptions, no standing instructions | Exa |
| `hosted` | Exa's hosted server, untouched: the same names, a newer version, and its own standing instructions | Exa |
| `plugin` | The hosted server plus the two skills of Exa's official Claude Code plugin, which is the setup Exa's docs recommend for Claude Code | Exa |
| `neutral` | Plain names and one plain line, no brand and no tips | this test |
| `short` | Exa's names with one line | this test |
| `when` | Exa's names, with a description that says when this tool is the better pick and when any search will do | this test |
| `instructions` | The package as shipped, plus standing server instructions that say when to use it | this test |
| `projectline` | The package as shipped, plus one line in a `CLAUDE.md` file in the working folder | this test |

Standing instructions are the `instructions` field a server may return when a client connects. Claude Code puts them in front of the agent for the whole session.

The official plugin is fetched by `scripts/fetch_plugin.sh` at the commit the official plugin directory pointed to on the run date, and is not copied into this repository. Its own connector entry needs a browser sign in, which a headless run cannot do. So the hosted connector is attached with an API key instead, and the plugin's skills are loaded untouched. For this condition the `Skill` tool is switched on, because skills need it. Helper agents stay off in the four tool set and are available, as always, in the default tool set.

## Two tool sets

- **Four web tools, loaded from the start** (`--tools WebSearch,WebFetch`). The agent can read every name and description before it picks.
- **Claude Code's full default tool set** (`--toolset default`). Here the web tools, built in and connector alike, sit behind a tool search step. The agent sees their names and has to load a tool before it can read its description. Standing instructions and project files are still in view.

## Two question sets

- **Set A** (`questions/questions.json`): 24 questions in three kinds: a quick fact, a question with conditions, and a request to find a list of companies. Written by the agent that built this test. Fixed and committed before the first run.
- **Set B** (`questions/questions_b.json`): a reviewer from another vendor read Set A and criticized it: too many questions open with the word "Find", several quick facts can be answered from memory, and some lists have no end. Its notes are in `questions/review_of_set_a.json`. The review arrived after the first run had started, so Set A was left as it was and the reviewer's own rewrites became Set B, fixed and committed before its run. The reviewer rewrote 22 of the 24 questions and left two as they were, so the two sets hold 46 different questions.

No question names a tool. The git history shows that each question set and each condition was committed before its runs.

## Two modes

- `first` (the main test): the runner stops a session as soon as its first search call has returned. Only the first pick is measured, and a run costs a few cents.
- `full`: sessions run to the end. This shows the whole sequence of calls, how many sessions used both sides, and which side had returned the links the final answer cites.

## What is counted

- **First search call.** The side of the first call to a search tool: built in, Exa, or none. When one message contains several tool calls, their order in the message decides.
- **First web tool of any kind.** The same, but a page read counts too. On quick facts the agent often reads a page it already knows and never searches.
- **Tool search requests, default tool set only.** What the agent asked the tool search step for first: a built in tool by name, a connector tool by name, or keywords.
- **Intervals.** Three repeats of one question are not three independent trials. The 95% interval therefore resamples whole questions (`questionBootstrap` in `src/stats.mjs`, fixed seed). Where every question gave the same result, for example Exa first in 0 of 66 runs, resampling has no spread and would print "0% to 0%". That would claim more than 22 questions can show, so the interval then counts each question once (Wilson): 0 of 22 questions gives 0% to 15%. Each row in `results/summary.json` says which of the two it used (`intervalMethod`), and also holds a plain Wilson interval over runs for comparison.
- **Text returned.** The number of characters the first search call handed back, by side.
- **Answer links, full sessions only.** Each link in the final answer is matched by code against the links each side had returned earlier in that session. Only the counts are kept.
- **Invalid runs.** A run is dropped when the Exa server was not connected, a search tool was missing from the session, or the session ended in an error. The number of dropped runs is reported.

## What is not claimed

- Nothing here says which tool finds better answers. No answer is graded. For accuracy, see the independent [Vals Web Search Index](https://www.vals.ai/benchmarks/web_search), which compares a model's native search with independent search tools on expert written tasks.
- Nothing here is about other clients, other model families or the API. It is one client, on one day.
- The built in tool is not a neutral baseline between vendors. It is the tool the agent already knows. The useful comparison is between conditions.
- The texts written for this test tell the agent when to use Exa. That they move the share is no surprise. How far they move it, and where, is what was measured.

## Choices a careful reader will ask about

| Concern | What was done |
|---|---|
| The built in tool cannot be renamed, reworded or moved | Only the Exa side changes. Read the results as condition against condition. |
| The hosted server is a newer version than the package | Both are tested as they come. They differ in more than their instructions, so `hosted` against `shipped` is not a clean test of instructions alone. `instructions` against `shipped` is. |
| With the full default tool set, the web tools sit behind a tool search step | Tested as its own arm. The main test loads all four web tools from the start so that wording can matter at all. |
| In the default tool set, as run here, the session lists no direct `WebFetch` tool | In the main test `WebFetch` is switched on, so each side has one search tool and one page reader. In the default tool set arm the built in side has a search tool only. |
| An agent prefers the tools it was trained with | Expected. The test measures how the share moves between conditions, not the starting level. |
| A session could learn from an earlier slow or failed call | Every run is a fresh session. |
| A project file could pull in personal instruction files from folders above it | Runs of `projectline` use a working folder outside the home folder. A probe confirmed that no personal file was in view. |
| Few questions, repeats that are not independent | Counts are shown everywhere. Intervals resample whole questions. Every single run is shown in the per question grid. |
| The questions were written by the same agent that built the test | Set B was rewritten by a reviewer from another vendor. Both sets are published in full. |
| The test was built by a Claude agent, and one side of it is a Claude agent | No model grades anything. The numbers are counts of tool calls, made by code. |
| Search results belong to the services that returned them | Nothing a search tool returned is published: no titles, snippets, page text or result links. Raw streams stay on the machine that ran the test. |
| The runs used a subscription login, not an API key | Stated in every results file. Cost is shown only for full sessions, as the list price figure the CLI reports. |
| Exa's optional tools (`agent_run`, `web_search_advanced_exa`) were not offered | Stated. The test covers the two default tools. The plugin's second skill is built around `agent_run`, so that skill cannot show its full effect here. |
| A first version of the `plugin` condition also switched on helper agents in the four tool set | That makes Claude Code drop its direct page reader, so the condition differed from the others in more than its skills. Those 72 runs were set aside and the condition was run again with the same built in tools as the others. In the set aside runs Exa came first more often, which suggests the agent reaches for the connector more when it has no page reader of its own. That was not a planned condition and is not in the results. |
| The plugin was not installed the way a person installs it | Its skills are loaded from a local copy with `--plugin-dir`, and its connector is replaced by the same hosted server with an API key. The agent sees the same skills and the same hosted tools, under slightly different tool names. |
| The web changes, and so do connectors | The run date and versions are recorded. The committed records are the evidence. A rerun gives new numbers. |
| Exa's package brings its own dependencies | The package is pinned at the version tested, and `package-lock.json` keeps its dependencies exactly as they resolved on the run date. `npm audit` reports advisories inside that tree. Updating them would change what was tested, so they are left alone. The package runs only on the machine that runs the test. |

## Run it

```
npm install
# put your Exa key after EXA_API_KEY= in a file named .env
npm run check-key
bash scripts/fetch_plugin.sh   # Exa's official plugin, for the plugin condition
bash scripts/run_matrix.sh     # the full set of runs behind the published numbers, then the report
```

Claude Code must be installed and signed in. A stopped run can be started again: finished runs are skipped. For the same reason a fresh copy of this repository runs nothing, because the published records are already there. To repeat the runs from zero, move the `runs` folder away first.

To test your own questions, copy `questions/questions.json`, change the questions, and run:

```
node src/runner.mjs --questions your-questions.json --label yours --conditions shipped,projectline
node src/report.mjs --first yours --alone
```

`--alone` reports that one label by itself, without the other arms of the published test.

To test your own wording, add a file in `conditions/` and a line in `conditions/conditions.json`. This prints the tool list exactly as the agent is shown it:

```
npm run tools -- --only web_search_exa,web_fetch_exa --wording conditions/wording_when.json
```

## Check it

```
npm test                 # the parser, the proxy, the counting and the report, on made up event streams
npm run typecheck
npm run check-results    # every published number rebuilds byte for byte from the committed records
```

The last check also fails when a number in the README was edited by hand, when the share card shows other numbers than the records give, or when a committed file holds text that a search tool returned. `npm run check-page -- <port>` opens the results page in headless Chrome and compares every number on it with the data file.
