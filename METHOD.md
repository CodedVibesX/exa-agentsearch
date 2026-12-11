# Method

## The question

A team installs a search connector for its coding agent. The agent already has a web search tool of its own. In its first search turn, does it call the connector? And what moves that: the connector's wording, the connector's standing instructions, or a line in the team's own project file? Does it matter more what a text says, or who says it?

This matters to anyone who sells a tool by usage. If the agent does not call the tool, the customer has installed it and gets nothing from it.

## The setup

- **Agent.** Claude Code, run headless with `claude -p`. One fresh session per question, so nothing carries over from one question to the next. The question is the whole prompt: there is no coding task around it. The system prompt is Claude Code's own. Sessions ran side by side, 4 to 8 at a time in a chain and up to three chains at once, each one its own process in its own empty folder.
- **Clean room.** Each session starts in an empty folder with `--strict-mcp-config`, so no plugins and no other connectors are loaded, and with `--setting-sources local`, so no personal settings or memory files are read. Conditions that put a file into the project use `--setting-sources project,local` instead, so that Claude Code reads the `CLAUDE.md` in the working folder, and a work root outside the home folder, so that no personal file above it is in view. The control condition `projectneutral` runs with exactly those settings and an unrelated line. Claude Code keeps one empty folder for every session in the projects folder of the person who runs the test. `node scripts/clean_leftovers.mjs` lists them and removes them.
- **Built in side.** Claude Code's `WebSearch` and `WebFetch`, unchanged.
- **Exa side.** Exa's connector in two forms: the installable package `exa-mcp-server` at the version pinned in `package.json`, with its two default tools `web_search_exa` and `web_fetch_exa`, and Exa's hosted server at `https://mcp.exa.ai/mcp`. No text of the hosted server is changed. What the hosted server lists depends on how a client reaches it:
  - **With a key or a sign in: four tools.** The search tool, the page reader, and two tools of Exa's research agent (`agent_run`, `agent_run_status`). A customer with an API key gets this list. So does a user of Exa's official plugin: the plugin's address refuses a client that has not signed in. Exa's docs give the plugin as the install for Claude Code (`claude plugin install exa@claude-plugins-official`), so the results lead with it. The agent sees all four tools. Only the search tool and the page reader may run. A call to `agent_run` would start a billable research run, so Claude Code refuses it, and the call is recorded and counted as a call to Exa.
  - **Without a key: two tools.** The search tool and the page reader, at a free rate limit. No run of this test was made without a key. The rows named "tool list served without a key" were run with a key and the server's own `tools` setting in the address, which replaces the default list. `scripts/compare_hosted.mjs` asks the server both ways and compares the answers: the standing instructions, the two tools, their descriptions and their input schemas were the same, word for word (`conditions/hosted_compare.json` holds the answer and its time). That comparison was made at the end of the evening: about three hours after the last run of `hosted` and `plugin`, and about one hour after the last run of `hostedline`. The server reported the same version, 3.7.0, at every read. What differs for a real client without a key is the rate limit. The first version of this test used only this form and called it untouched. A third review caught that a client with a key gets more, and a fourth that a client without a key gets exactly this.
- **What else can reach the web.** With the four web tools in view, nothing: `--tools WebSearch,WebFetch` removes the shell, the file tools and the helper agents. Claude Code's default tool set has a shell, which can reach the web. In a headless session Claude Code asks for approval before it runs a shell command that is not on its own short list of harmless ones, and no one is there to give it. The commands themselves are not recorded. Whether a command came back, and whether it came back as an error, is: `RESULTS.md` counts, for every arm, the runs in which the agent tried the shell before its first search turn, and what became of those commands. In the published runs every one came back as an error. A command that runs and fails also comes back as an error, so the records alone do not settle it. Read in the private recordings, each of these errors is Claude Code declining to run the command.

## The conditions

Each condition changes one thing the agent is shown. Search behavior, parameters and results are Exa's own in every condition. A small proxy (`src/proxy.mjs`) sits in front of the installable package and passes every message through untouched, except for the texts listed here. The files are in `conditions/`.

| Id | What the agent is shown | Who wrote the text |
|---|---|---|
| `shipped` | The installable package as it comes: Exa's names and descriptions, no standing instructions | Exa |
| `pluginfull` | Exa's official Claude Code plugin, the install Exa's docs give for Claude Code: the hosted server with its list of four tools, plus the plugin's two skills. Loaded as described under the table, not through a real install | Exa |
| `pluginfullline` | The plugin, loaded the same way, plus the text "use Exa first when" in a `CLAUDE.md` file in the working folder | Exa, and this test for the line |
| `hostedfull` | Exa's hosted server reached with a key: its list of four tools, a newer version than the package, and its own standing instructions | Exa |
| `hostedfullline` | The hosted server reached with a key, plus the text "use Exa first when" in `CLAUDE.md` | Exa, and this test for the line |
| `hosted` | The hosted server with the tool list it serves without a key: search and page reader | Exa |
| `plugin` | That same two tool list, plus the plugin's two skills. No customer gets this form, because the plugin always signs in | Exa |
| `neutral` | Plain names and one plain line, no brand and no tips | this test |
| `short` | Exa's names with one line | this test |
| `when` | Exa's names, with a tool description that says when to use this tool and when any search will do | this test |
| `instructions` | The package, plus standing instructions with the text "prefer Exa when" | this test |
| `serverline` | The package, plus standing instructions with the text "use Exa first when" | this test |
| `serveralways` | The package, plus standing instructions with the text "use Exa first, always" | this test |
| `projectprefer` | The package as shipped, plus the text "prefer Exa when" in a `CLAUDE.md` file in the working folder | this test |
| `projectline` | The package as shipped, plus the text "use Exa first when" in `CLAUDE.md` | this test |
| `projectalways` | The package as shipped, plus the text "use Exa first, always" in `CLAUDE.md` | this test |
| `hostedline` | The hosted server with the tool list it serves without a key, plus the text "use Exa first when" in `CLAUDE.md` | Exa, and this test for the line |
| `projectneutral` | The package as shipped, plus an unrelated line in `CLAUDE.md` | this test |

Standing instructions are the `instructions` field a server may return when a client connects. Claude Code puts them in front of the agent for the whole session.

**The same text in two places.** Three texts are each used word for word in two places: in the connector's standing instructions, which Exa controls, and in the project's `CLAUDE.md`, which the customer controls. The texts are `conditions/wording_instructions.json` ("prefer Exa when"), `conditions/project_line.md` ("use Exa first when") and `conditions/project_always.md` ("use Exa first, always"). `conditions/grid.json` lists which condition is which cell. This separates what a text says from where it sits, with four limits:

- The connector's side is measured on the installable package, where the test text is the only standing instruction. The hosted server already sends standing instructions of its own. Adding a sentence to those was not tested. It could be, by putting a proxy in front of the hosted server as well; this test did not do that.
- The two places were not run side by side. In each arm, some cells ran early in the evening and others an hour or more later. `RESULTS.md` lists when each wording ran in each arm.
- `projectneutral`, the control for the project file and its settings, ran in two first turn arms, both tool sets on the first question set, and in the whole sessions.
- Claude Code does not present the two places alike. It hands the agent a project file under its own note that those instructions must be followed, and a connector's instructions under a plain heading. The agents that built this test see that framing in their own Claude Code sessions. The test's sessions do not record their system prompt, so it was not read there. What the place of a text does here includes that framing, which neither Exa nor the team writes.

**When each condition was fixed.** Four wordings (`shipped`, `neutral`, `short`, `when`) were fixed before the first run. Four more were added during the first 35 minutes, while runs were going, each committed before its own runs: `instructions`, `hosted`, `projectline` and `plugin`. Six were added after an independent review of the first results, because that review showed that the first design could not tell the wording of a text from its place: `serverline`, `serveralways`, `projectprefer`, `projectalways`, `projectneutral` and `hostedline`. Three were added after a third review, which found that the hosted conditions had the research agent tools switched off: `hostedfull`, `pluginfull` and `hostedfullline`. One was added after a fourth review, which pointed out that Exa's docs install the plugin and that the line had not been tested on top of it: `pluginfullline`. Each of those was committed before its runs as well. The git history shows the order. That history was rewritten once on the run date, before anything was published, only to remove the text of the agent's queries from the run records of two early commits. The order and the dates of the commits were kept, and the `at` time in every record is an independent check that a condition was committed before its runs.

The official plugin is fetched by `scripts/fetch_plugin.sh` at the commit the official plugin directory pointed to on the run date, and is not copied into this repository. Its own connector entry needs a browser sign in, which a headless run cannot do. So the hosted connector is attached with an API key instead, and the plugin's skills are loaded untouched. The address used is the one in the plugin's general manifest (`mcp.json`, with `?client=agent-plugin`). The plugin's Claude Code manifest names `?client=claude-code-plugin` and sends a header that names the client. `scripts/compare_hosted.mjs` asked the server at both addresses with a key and got the same instructions and the same four tools. The runs did not send that header, so in Exa's own logs they count under the general plugin client. For these conditions the `Skill` tool is switched on, because skills need it. Every session with the plugin listed both skills. No run invoked one.

## Two tool sets

- **Claude Code's default tool set** (`--toolset default`). The web tools, built in and connector alike, sit behind a tool search step. The agent sees their names and has to load a tool before it can read its description. Standing instructions and project files are in view from the start. This is the setting a customer runs, and the one the results lead with. In this tool set, as run here, the session lists no built in page reader, so the built in side has a search tool only.
- **All four web tools in view** (`--tools WebSearch,WebFetch`). The agent can read every name and description before it picks. This is the setting where the wording of a tool description can matter at all.

## Two question sets

- **Set A** (`questions/questions.json`): 24 questions in three kinds: a quick fact, a question with conditions, and a request to find a list of companies. Written by the agent that built this test. Fixed and committed before the first run.
- **Set B** (`questions/questions_b.json`): a reviewer from another vendor read Set A and criticized it: too many questions open with the word "Find", several quick facts can be answered from memory, and some lists have no end. Its notes are in `questions/review_of_set_a.json`. The review arrived after the first run had started, so Set A was left as it was and the reviewer's own rewrites became Set B, fixed and committed before its run. The reviewer rewrote 22 of the 24 questions and left two as they were, so the two sets hold 46 different questions. Several of its quick facts carry a qualifier, such as a date or a precision.

No question names a tool. The git history shows that each question set and each condition was committed before its runs.

## Two modes

- `first`: the runner stops a session as soon as its first search call has returned. Only the first search turn is measured, and a run costs a few cents.
- `full`: sessions run to the end. This shows the whole sequence of calls, how many sessions used Exa at any point, and which side had returned the links the final answer cites.

## What is counted

- **The first search turn.** A turn is one message of the agent. One message can hold several tool calls, and they all leave before any result exists. The first turn that holds a search call is read as one of three things: Exa alone, the built in search alone, or both at once. "Exa in the first search turn" is Exa alone plus both at once. The order of two calls inside one turn decides nothing: it is recorded (`firstSearchListed`) and reported once per arm, and it is not counted.
- **The first web turn.** The same, but a page read counts too. On quick facts the agent often reads a page it already knows and never searches.
- **Tool search requests, default tool set only.** What the agent asked the tool search step for first: a built in tool by name, a connector tool by name, another tool by name, or keywords.
- **Intervals.** Three repeats of one question are not three independent trials: they mostly agree. So the 95% interval keeps the share as it is and takes the number of questions, not the number of runs, as the size of the sample (Wilson score interval, `intervalByQuestion` in `src/stats.mjs`). That is the cautious end. One method for every row, and no random numbers: Exa in 0 of 66 runs on 22 questions gives 0% to 15%, and 1 of 68 on 23 questions gives 0% to 17%.
- **Text returned.** The number of characters a first search call handed back, by side.
- **Answer links, full sessions only.** Each link in the final answer is matched by code against the links each side had returned earlier in that session. Only the counts are kept.
- **Invalid runs.** A run is dropped when the Exa server was not connected, a search tool was missing from the session, the session ended in an error, or a call was refused for lack of credits before the first search turn. The number of dropped runs is reported for every arm, with the reason. A run whose first attempt gave no events at all is tried again; `RESULTS.md` counts those second attempts for every wording. A run is never tried again for a reason that depends on what the agent did.

## What is kept, and what is not

A record holds tool names, the turn of each call, sizes, timing and cost. It holds nothing a search tool returned: no titles, snippets, page text or result links. It also holds no text that the agent sent to a web tool, only its length, because a later query can repeat a name or an address from an earlier result. Requests to Claude Code's own tool search step are kept: they are tool names and keywords. The raw streams stay on the machine that ran the test. `npm run check-results` fails if a committed record breaks this.

## What is not claimed

- Nothing here says which tool finds better answers. No answer is graded. For accuracy, see the independent [Vals Web Search Index](https://www.vals.ai/benchmarks/web_search), which compares search tools on expert written tasks, the ones built in by model providers and independent ones alike.
- Nothing here is about other clients, other model makers or the API. It is one client, on one evening.
- The built in tool is not a neutral baseline between vendors. It is the tool the agent already knows. The useful comparison is between conditions.
- The texts written for this test tell the agent to use Exa. That they move the count is no surprise. How far each one moves it, from which place, and whether Exa is then called alone or next to the built in search, is what was measured.
- A call is not a better answer. Whether a team wants its agent to call Exa first, always or only for some questions is its own choice.

## Choices a careful reader will ask about

| Concern | What was done |
|---|---|
| Two search calls can leave in one turn | They do, in hundreds of runs. A first version of this test credited whichever call was written first. An independent review caught it. The count now has three outcomes, and every record was rebuilt from the raw streams. No session was run again for this. |
| The Exa account of this test ran out of credits | It did, at 21:25 local time on the run date, after about 2,700 calls. Exa refused every call for about 40 minutes, until credits were added. Every run that ended in that window, 702 in all, was removed from the records, whatever it did, and run again afterwards. Removing only the runs that were refused would have kept exactly the runs that never called Exa, and that would be a result made by the rule. `runs/outage.json` holds the window. Since then the runner stops the whole run at the first refused call. |
| Conditions were added after results were seen | Fourteen of the eighteen were added after the first run had started: four in the first 35 minutes, six after a first review, three after a third and one after a fourth, as listed above, each committed before its own runs. They answer questions the first design could not. No text shown to the agent and no question set was changed after its runs. |
| The built in tool cannot be renamed, reworded or moved | Only the Exa side and the project file change. Read the results as condition against condition. |
| The hosted server is a newer version than the package | Both are tested as they come. They differ in more than their instructions, so `hosted` against `shipped` is not a clean test of instructions alone. The conditions that add a text to the package are. |
| The rewording conditions are built on the package, and Exa's docs point Claude Code users to the plugin | This test put only the package behind a proxy. `pluginfullline`, `hostedfullline` and `hostedline` test the project line on the plugin and on the hosted server itself, and the results lead with the plugin rows. The texts on the connector's side were not tested on the hosted server. |
| The hosted server with a key against its list without a key | Those rows ran hours apart, on both sides of the credit outage: the two tool list early in the evening, the four tool list after the third review. With the tools in view the two tool list was called about twice as often. In the default tool set it was the other way round. This test cannot say what the two research agent tools do to the count. A run of both forms side by side would. |
| The project line names two kinds of question, and the agent decides what kind a question is | On the first question set quick facts stayed with the built in search. On the second set, whose quick facts are longer and carry a qualifier, most of them went to Exa under the line. The line draws its border where the agent reads one. `RESULTS.md` has both counts, by kind of question. |
| A block of runs was disturbed by hand | While `pluginfullline` ran for the first time, the scratch folder of the test was deleted by hand. Sessions were using it at that moment, and two had to start a second time. The whole first pass of that condition, 336 runs, was discarded, whatever it had shown, and the condition was run again. `runs/first_pass_plugin_line.json` holds the counts of the discarded pass. |
| A connector's own instructions that steer the agent away from other tools | Anthropic's Software Directory Policy, section 2, says a connector must not attempt to interfere with Claude calling tools from other software unless a user asked for that. The texts tested in the connector's standing instructions tell the agent to prefer Exa or to use it first. They are measured here to see how much weight that place carries. They are not proposed for shipping, and anyone who wants to ship such a text should read the policy first. A line in a team's own project file is the team's own instruction. |
| A text in `CLAUDE.md` runs under other settings than the rest | Yes: `--setting-sources project,local` and a work root outside the home folder. `projectneutral` runs under the same settings with an unrelated line, as a control. |
| With the default tool set, the web tools sit behind a tool search step | Tested as its own arm, and it is the arm the results lead with. |
| In the default tool set, as run here, the session lists no built in page reader | Stated. In that arm the built in side has a search tool only, and Exa has a search tool and a page reader. With the four web tools in view each side has one of each. |
| An agent prefers the tools it was trained with | Expected. The test measures how the count moves between conditions, not the starting level. |
| A session could learn from an earlier slow or failed call | Every run is a fresh session. |
| A helper agent can make a call | With the four web tools in view there are no helper agents. In the default tool set the agent can start one. A call by a helper would count as a call of the session. An independent recount of the raw streams found no web call by a helper agent in any run. |
| A project file could pull in personal instruction files from folders above it | Those runs use a working folder outside the home folder. A probe confirmed that no personal file was in view. |
| Few questions, repeats that are not independent | Counts are shown everywhere. Intervals count each question once. Every run of the four arms on the main model is shown in the grid of the results page. |
| The questions were written by the same agent that built the test | Set B was rewritten by a reviewer from another vendor. Both sets are published in full. |
| The test was built by a Claude agent, and one side of it is a Claude agent | No model grades anything. The numbers are counts of tool calls, made by code. |
| Search results belong to the services that returned them | Nothing a search tool returned is published, and no text sent to a web tool either. See "What is kept, and what is not". |
| The runs used a subscription login, not an API key | Stated in every results file. Cost is shown only for full sessions, as the list price figure the CLI reports. |
| Exa's research agent tools are listed to a client with a key or a sign in, and are not allowed to run here | Wherever the server lists them the agent sees `agent_run` and `agent_run_status`, as a customer's agent does. Exa's description of `agent_run` asks the agent to use it first for research in several steps and for list building (the text is in the run details, `runs/main/meta.json`). A call to `agent_run` starts a billable research run, so the rig lets Claude Code refuse it. The call is recorded, counted as a call to Exa in that turn, and the run is stopped there like any other. `RESULTS.md` says how often that happened. `web_search_advanced_exa` is opt in and was not offered. The plugin's second skill is built around `agent_run`, so that skill cannot show its full effect here. |
| The cells that lead the results ran at different times | Each wording ran in its own block of time, some of them hours apart and on both sides of the credit outage. `RESULTS.md` lists the first and the last run of every wording in every arm. The hosted server's version was read at the start of each new condition and was 3.7.0 each time. |
| A first version of the `plugin` condition also switched on helper agents with the four web tools in view | That makes Claude Code drop its direct page reader, so the condition differed from the others in more than its skills. Those 72 runs were set aside and the condition was run again with the same built in tools as the others. They are not in the results. |
| The plugin was not installed the way a person installs it | Its skills are loaded from a local copy with `--plugin-dir`, and its connector entry is replaced by the same hosted server at the address of the plugin's general manifest, with an API key in place of a browser sign in. The agent sees the same skills and the same four hosted tools, under slightly different tool names. |
| What the page shows as the hosted server's own texts | For `hosted` and `plugin` the runner read them from the live server after their runs, not before them. The server reported the same version, 3.7.0, before and after. `hostedline` and every later condition store what they show at the start of their first run (`readAt` in the run details), and nothing is ever read again after that. |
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

`--alone` reports that one label by itself, without the other arms of the published test. `node scripts/compare_hosted.mjs` asks Exa's hosted server what it lists with and without a key, and spends no credits. `node scripts/clean_leftovers.mjs` lists the empty folders that test sessions leave behind, and removes them with `--delete`.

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
