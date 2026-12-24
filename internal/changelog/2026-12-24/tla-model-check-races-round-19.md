# Three more faults found with TLA-ts model checking, round 19

- A linked repo whose setup was cut off now gets the work it already pushed. When the setup ran again, Eva started its branch from the base instead, and the next push was refused (`checkoutLinkedRepoBranch`).
- A linked repo whose dependency install was cut off is installed again. Eva used to take the half-filled `node_modules` folder for a finished install (`dependenciesInstalledCommand`).
- A linked repo whose setup was cut off now gets its dev server. Eva started the server only straight after a fresh clone, so the second run skipped it (`prepareLinkedRepo`).
