# Two more faults found with TLA-ts model checking, round 21

- A preview repair that overlaps a relaunch no longer leaves two copies of a background command. The check, the stop and the launch now run as one locked step in the sandbox (`runBackgroundCommands`).
- A snapshot build that takes more than 30 minutes is no longer ended by the next build. Real builds take up to 52 minutes. Eva now asks if the build's workflow still runs (`isBuildWorking`).
