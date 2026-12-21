# Prompt audit fixes

- Doc interviews and evaluations drop Zod's `$schema` key from the output schema (`buildOutputSchema`). The Claude CLI exits at launch when the key is present.
- "Find critical bugs" may finish without a commit, so a run that finds nothing no longer counts as failed.
- An evaluation reply of the wrong shape is saved as an error. It used to show as completed with no issues.
- Automation presets no longer mention Slack or opening pull requests. "Add test coverage" may run the test files it changed.
- The Thermo-Nuclear review and code structure presets are shorter and no longer contradict themselves.
- Skills say that `/?agent` works. `docs/eva-ui.md` names current components, and `docs/skullet.md` is gone.
