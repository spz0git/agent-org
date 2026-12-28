# Agent Org

A Claude Code plugin: run a feature, or a document such as a spec, requirements or a UI review, through an org of expert agents. Leads settle the "what" with you in numbered calls, a chief checks their claims against the code, you approve on one screen, builders build on branches, an independent QA checks the result against the spec, and you get your active minutes.

```
/plugin marketplace add spz0git/agent-org
/plugin install agent-org@agent-org
```

Then, in a git repo: `/agent-org:org <what you want built>`. When the result is a document, any folder will do: `/agent-org:org <the spec, analysis or review you want>`. Nothing is built; the QA checks the text against its sources.

How it works, the library of specialties and lenses, and exactly what it runs and writes: [plugin/agent-org/README.md](plugin/agent-org/README.md).

MIT licensed. See [LICENSE](LICENSE).
