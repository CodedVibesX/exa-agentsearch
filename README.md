# exa-agentsearch

**A team installs Exa in Claude Code. In its first search turn the agent still reaches for its own built in search. This is a field test of how often it calls Exa, and of which words, in which place, change that.** Built as a go to market engineering work sample for [Exa](https://exa.ai).

**Live results page: [codedvibesx.github.io/exa-agentsearch](https://codedvibesx.github.io/exa-agentsearch/)** &nbsp; [![ci](https://github.com/CodedVibesX/exa-agentsearch/actions/workflows/ci.yml/badge.svg)](https://github.com/CodedVibesX/exa-agentsearch/actions/workflows/ci.yml) (green only when the tests pass and every published number rebuilds from the committed records)

[Method](METHOD.md) · [Every number](RESULTS.md) · [The questions](questions/questions.json)

## What it found

<!-- results:start -->
**Runs in which the agent called Exa in its first search turn. Exa's official plugin: 13 of 66. Exa's hosted connector, with a key: 9 of 66. Official plugin, plus the project line: 50 of 72.**

![Three rows of tiles, one tile for each run. First question set, Claude Code's default tool set.](docs/card.png)

How the plugin was loaded here: its skills from a local copy, and its server with a key in place of the browser sign in, which a run without a person cannot do. Exa's docs give the same four tools for a key and for a sign in. The tool names differ slightly from a real install. The research agent tool was listed and not allowed to run.

Hosted connector, tool list served without a key, not in the picture: 2 of 66.

With the line, by kind of question: the kinds it names, 48 of 48 runs that searched; quick facts, 2 of 24. Second question set, Claude Code's default tool set: 45 of 45 runs that searched; quick facts, 14 of 24.

Why so few without the line: in this tool set the agent sees only the names of the web tools until it loads one. In the runs of the rows above that have no line, its first request was for its own search alone, by name, in 107 of 132.

95% intervals (First question set, Claude Code's default tool set), counting each question once: 13 of 66 is 8 to 40%, 9 of 66 is 5 to 33%, 50 of 72 is 49 to 84%. The first two overlap: this test cannot tell those two apart. A row is the same questions asked 3 times each, not that many customers.
<!-- results:end -->

## The one line

A team adds this to its own `CLAUDE.md` (`conditions/project_line.md`):

```
For questions with conditions, or requests for a list of companies or sources, use the Exa tools first: they return the text of the pages, not only links. For one quick fact, any web search will do.
```

It is the team's own instruction to its own agent. On the two kinds of question it names, every run that searched called Exa in its first search turn, in every arm, and almost always Exa alone.

Quick facts are its soft edge. Short ones nearly all stayed with the built in search. In the second question set an outside reviewer had rewritten them into longer questions, and there most of them went to Exa too. The line draws its border where the agent reads one, not where I drew it.

## What I would do with this at Exa

1. Put the one line into the install docs and the plugin's README, as a setup step that the customer takes. It is their own instruction and one paste. On the kinds of question it names, every run that searched went to Exa. Quick facts are its soft edge: short ones nearly all stayed with the built in search, and most of the longer ones in the second question set went to Exa too. An Exa search also hands back far more text than the built in one, so the docs should say what the customer gets for that.
2. Find the workspaces that connected and whose calls stay low. Exa can see that from its side. I cannot. Send the line to half of them, picked at random, and compare the two halves after two weeks. Quiet workspaces drift up by themselves, so a count before and after would flatter the line.
3. Use this rig as the lab check before a change to the docs or to the server's text ships. Inside Exa the research agent tool can run for real, which I could not pay for. Read any server text against the directory policy first.
4. Found on the way: the README of Exa's server repository lists the research agent tool as optional, and the hosted server lists it by default to a client with a key. One of the two is out of date.

I have not seen Exa's usage data. This is what these counts point to.

## What the numbers say

1. **Installed is not the same as called, in the first search turn.** Exa's docs install Exa in Claude Code through its plugin. With the plugin loaded, in Claude Code's default tool set, the agent called Exa in its first search turn in about one run in five, and nearly always next to a built in search, not instead of it. With the hosted address and a key it was about one run in seven. With the tool list that the hosted server gives a client without a key, it was 2 runs in 66, and 8 in 68 on the second question set. In that tool set the agent sees only the names of the web tools until it loads one. Most of the time it asks for its own search by name, and then it does not read Exa's descriptions before its first search. A reworded description did not help there. The plugin's skills were listed in every session and never invoked.
2. **With the tools in view it is called more often, and still mostly next to the built in search.** With all four web tools loaded from the start, the plugin and the hosted connector with a key were called in about a quarter of the runs on the main model, most of them side by side with a built in search. With the tool list served without a key the hosted connector was called about twice as often, and on the main model never alone. In the default tool set it is the other way round, and those rows ran hours apart, on both sides of a credit outage. So this test cannot say what the two research agent tools do to the count. The second model called the hosted connector more often.
3. **A line in the team's own project file is followed.** The sentence "use the Exa tools first" for two kinds of question, placed in the project's `CLAUDE.md`, brought a call to Exa in every run of those two kinds that searched, in every arm: on top of the plugin, of the hosted connector in both forms, and of the installable package. In all but 2 of those runs the agent called Exa alone.
4. **The same sentence from the connector's side moves the agent less often.** Put word for word into the standing instructions of the installable package, it brought a call to Exa on nearly every such run with the tools in view, in some of them next to a built in search, and on most of them, not all, in the default tool set. It was not tested on top of the hosted connector's own instructions. Part of that gap is not Exa's or the team's to write: Claude Code hands the agent a project file under its own note that it must be followed, and a connector's instructions under a plain heading.
5. **Where a text sits also changes how far it reaches.** On the first question set, "Prefer Exa when", which names the same two kinds of question, left quick facts alone from the connector's instructions and pulled many of them to Exa from the project file. "Use Exa first when" kept nearly all quick facts with the built in search from either place. On the second question set it did not: from the project file it pulled most of the rewritten quick facts to Exa. The blunt text, "for any web search", pulled in everything from the project file and most of it from the connector's instructions. The tables below and `RESULTS.md` have every cell.
6. **A project file by itself does nothing.** An unrelated line in the same `CLAUDE.md` left the count where the bare package had it.

## Who may say it

A team's project file is the team's own instruction to its own agent. A connector's instructions are a different matter. Anthropic's Software Directory Policy says a connector must not "attempt to interfere with Claude calling tools from other software" unless a user asked for that ([policy, section 2](https://support.claude.com/en/articles/13145358)). A server text that tells the agent to use Exa first, ahead of its built in search, may fall under that rule. A description of what a tool does and when it fits is what the same policy asks for.

So the numbers for the connector's side are a measurement of how much weight that place carries. They are not advice to ship those texts. Of the three texts tested here, "Prefer Exa when" is the closest to a plain description. A version of it without the word prefer, tested on the hosted server, is the next thing to try. This is my reading of a public policy, not a legal one: read it before shipping anything of the kind.

## The counts behind it

<!-- counts:start -->
5,640 runs between 2026-12-11 00:27 and 04:32 UTC with Claude Code 2.1.311, model `claude-sonnet-5-5`, and `claude-opus-5-5` as a second model. A cell reads: runs in which Exa was called in the first search turn, of the runs that made a search call. "Alone" means the built in search was not called in that turn. Otherwise both were called at once.

| What the agent was shown | Claude Code's default tool set | All four web tools in view |
|---|---:|---:|
| Exa's official plugin | 13 of 66, 0 alone | 19 of 69, 7 alone |
| Official plugin, plus the project line | 50 of 72, 50 alone | 49 of 72, 49 alone |
| Exa's hosted connector, with a key | 9 of 66, 0 alone | 16 of 66, 2 alone |
| Hosted connector with a key, plus the project line | 48 of 72, 48 alone | 51 of 72, 51 alone |
| Hosted connector, tool list served without a key | 2 of 66, 0 alone | 31 of 68, 0 alone |
| Hosted connector, tool list served without a key, plus the project line | 50 of 72, 50 alone | 51 of 71, 51 alone |
| Plugin's skills on the tool list served without a key | 5 of 67, 0 alone | 22 of 68, 7 alone |
| Exa's installable package, as shipped | 2 of 67, 0 alone | 3 of 66, 0 alone |
| Project file: use Exa first when | 49 of 72, 49 alone | 48 of 70, 48 alone |
| Project file with an unrelated line | 1 of 68, 0 alone | 2 of 67, 0 alone |

Exa's hosted server lists four tools to a client that sends a key or signs in: search, page reader and two research agent tools. To a client with no key it lists the first two. The plugin's address asks for a sign in, so the plugin always gets all four. The rows named "tool list served without a key" were run with a key and a filter that gives that same list, word for word (`conditions/hosted_compare.json`).

The research agent tool was listed in 1,344 runs. This test does not let it run, because one call starts a billable research run, and it counts a call to it as a call to Exa. That happened in the first search turn of 2 runs.
The plugin's skills were listed to the agent in 984 of the 984 runs with the plugin, and a skill was invoked 0 times.

The same three texts in two places, word for word. The connector side is measured on the installable package:

| Text | In the connector's standing instructions, default tool set | In the connector's standing instructions, tools in view | In the project's CLAUDE.md, default tool set | In the project's CLAUDE.md, tools in view |
|---|---:|---:|---:|---:|
| Prefer Exa when | 27 of 67, 18 alone | 41 of 68, 1 alone | 58 of 72, 58 alone | 66 of 69, 56 alone |
| Use Exa first when | 33 of 66, 30 alone | 48 of 69, 38 alone | 49 of 72, 49 alone | 48 of 70, 48 alone |
| Use Exa first, always | 50 of 66, 47 alone | 69 of 69, 69 alone | 72 of 72, 72 alone | 70 of 70, 70 alone |

Quick facts alone, first question set, in the same order of columns:

| Text | In the connector's standing instructions, default tool set | In the connector's standing instructions, tools in view | In the project's CLAUDE.md, default tool set | In the project's CLAUDE.md, tools in view |
|---|---:|---:|---:|---:|
| Prefer Exa when | 0 of 22 | 0 of 21 | 10 of 24 | 18 of 21 |
| Use Exa first when | 0 of 21 | 0 of 21 | 1 of 24 | 0 of 22 |
| Use Exa first, always | 11 of 21 | 21 of 21 | 24 of 24 | 22 of 22 |

- Second question set, rewritten by an outside reviewer, default tool set. Exa's official plugin: 12 of 66, 2 alone. Exa's hosted connector, with a key: 10 of 66, 0 alone. Official plugin, plus the project line: 59 of 69, 59 alone. Hosted connector with a key, plus the project line: 60 of 69, 60 alone. Project file: use Exa first when: 60 of 67, 60 alone.
- Second question set, four web tools in view. Exa's official plugin: 15 of 60, 4 alone. Exa's hosted connector, with a key: 15 of 57, 0 alone. Official plugin, plus the project line: 58 of 68, 58 alone. Hosted connector with a key, plus the project line: 58 of 64, 58 alone. Project file: use Exa first when: 55 of 64, 55 alone.
- Second model `claude-opus-5-5`, four web tools in view only. Exa's official plugin: 15 of 46, 6 alone. Exa's hosted connector, with a key: 20 of 45, 4 alone. Official plugin, plus the project line: 33 of 47, 33 alone. Hosted connector with a key, plus the project line: 32 of 46, 32 alone. Project file: use Exa first when: 32 of 46, 32 alone.
- Whole sessions, left to finish, first question set, four web tools in view only: sessions that used Exa at any point. Exa's installable package, as shipped: 2 of 24. Hosted connector, tool list served without a key: 10 of 24. Plugin's skills on the tool list served without a key: 8 of 24. Hosted connector, tool list served without a key, plus the project line: 19 of 24. Project file: use Exa first when: 17 of 24. No whole session was run in the default tool set, and none with the research agent tool listed.
- Official plugin, plus the project line, by kind of question (named kinds are questions with conditions and requests for a list). First question set, four web tools in view: named kinds 48 of 48 that searched, quick facts 1 of 24. Second question set, four web tools in view: named kinds 46 of 46 that searched (2 did not search), quick facts 12 of 22. First question set, Claude Code's default tool set: named kinds 48 of 48 that searched, quick facts 2 of 24. Second question set, Claude Code's default tool set: named kinds 45 of 45 that searched (3 did not search), quick facts 14 of 24. Second model, first question set, four web tools in view: named kinds 32 of 32 that searched, quick facts 1 of 15.
- Hosted connector with a key, plus the project line, by kind of question (named kinds are questions with conditions and requests for a list). First question set, four web tools in view: named kinds 48 of 48 that searched, quick facts 3 of 24. Second question set, four web tools in view: named kinds 45 of 45 that searched (3 did not search), quick facts 13 of 19. First question set, Claude Code's default tool set: named kinds 48 of 48 that searched, quick facts 0 of 24. Second question set, Claude Code's default tool set: named kinds 45 of 45 that searched (3 did not search), quick facts 15 of 24. Second model, first question set, four web tools in view: named kinds 32 of 32 that searched, quick facts 0 of 14.
- Project file: use Exa first when, by kind of question (named kinds are questions with conditions and requests for a list). First question set, four web tools in view: named kinds 48 of 48 that searched, quick facts 0 of 22. Second question set, four web tools in view: named kinds 45 of 45 that searched (3 did not search), quick facts 10 of 19. First question set, Claude Code's default tool set: named kinds 48 of 48 that searched, quick facts 1 of 24. Second question set, Claude Code's default tool set: named kinds 45 of 45 that searched (3 did not search), quick facts 15 of 22. Second model, first question set, four web tools in view: named kinds 32 of 32 that searched, quick facts 0 of 14.
- In the default tool set the agent sees tool names only until it loads a tool. In the rows of the picture that have no line, on the first question set, its first request to the tool search step asked by name for a built in tool alone in 107 of the 132 runs that used that step, and for a connector tool, alone or together with a built in tool, in 25. On the second question set: 98 of 144. `RESULTS.md` has this for every row.
- Text handed back by a run's first search call to each side that came back with a result (first question set, four web tools in view): a median of 3,488 characters from the built in search (644 calls) and 27,088 from Exa (598 calls).
- The default tool set has a shell, which can reach the web. The agent tried a shell command before its first search turn in 11 runs (First question set, Claude Code's default tool set 4, Second question set, Claude Code's default tool set 7), 24 commands in all: every one came back as an error. The commands themselves are not recorded.
- Runs that made no search call are not in a cell. `RESULTS.md` has them, and every other count.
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

More and more often the first reader of a tool's description is an agent. In the default tool set of the Claude Code version tested here, that reader does not see the description before it picks. What it sees in every session is the connector's standing instructions and the team's own project file.

## What this is not

- Not an accuracy test. No answer is graded and no winner is named. For accuracy, see the independent [Vals Web Search Index](https://www.vals.ai/benchmarks/web_search). Whether the answers get better when the agent calls Exa is the next question, and this test does not answer it.
- Not advice to route everything through one tool. A call is not a better answer, and whether an agent should call Exa first, always or only for some questions is the team's choice.
- Not a large study. One client, two models of one maker, one evening, two sets of 24 questions (46 different questions: an outside reviewer rewrote 22 of the first 24). Every prompt is one bare question, with no coding task around it, in a folder that holds only the connector's settings file and at most a short project file. The runs fit into one evening because up to 24 sessions ran side by side, each one its own process in its own empty folder. The second model and the whole sessions ran only with the four web tools in view, and no whole session ran with the server's four tool list. No run was made without a key: the rows for the tool list served without a key used a key and a filter that gives that same list. Exa's research agent tool was listed wherever a key or a sign in lists it, and was not allowed to run. The plugin's skills were loaded from a local copy, and its sign in was replaced by a key. Counts are shown everywhere, intervals count each question once, and the results page shows every run of the four arms on the main model.
- Not a copy of anyone's search results. Nothing a search tool returned is published, and no text sent to a search tool either.

## Run it on your own questions

```
npm install
# put your Exa key after EXA_API_KEY= in a file named .env
npm run check-key
node src/runner.mjs --questions your-questions.json --label yours --conditions shipped,projectline
node src/report.mjs --first yours --alone
node scripts/clean_leftovers.mjs
```

Claude Code must be installed and signed in. Your question file has the shape of `questions/questions.json`. The report command rewrites `RESULTS.md` and the page data in your copy with your runs alone; serve the `docs` folder to see your own page. The last command lists the empty folders that the test sessions leave in your Claude projects folder, and removes them with `--delete`. `METHOD.md` explains every choice and how to repeat the full set of runs behind the published numbers.

## How it was built

I direct AI agents: they wrote this code and ran the test. I started with a different plan, an accuracy contest between the two search tools. Two outside reviews changed it: a hostile review of the design, before any run, which cut the contest and left the question of which tool the agent reaches for, and a second vendor's read of the questions, minutes into the first run, which became the second question set (`questions/review_of_set_a.json`).

Then independent reviewers went through the results, four times. The first round found a real flaw: when the agent sent two searches in one turn, the count credited whichever was written first. The count was rebuilt from the raw recordings with three outcomes instead of two, and six conditions were added to answer the question that review raised. The second round caught a rule that kept the wrong sessions after the test's Exa credits ran out, and pointed to the directory policy quoted above. The third found that my setup had switched off the research tools that the hosted connector lists once a key is used, so those rows were run again with the server's own list. The fourth pointed out that Exa's docs install the plugin and that the line had never been tested on top of it, and that one sentence here said more about quick facts than the counts do. One more condition was run, and the sentence was cut down to what the counts carry. `METHOD.md` has the details. My rule for the results: every number gets published as it came out.

Larry · [codedvibesx.github.io](https://codedvibesx.github.io/)
