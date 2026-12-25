import approved_small_choice from "./approved-small-choice";
import guard_full_list from "./guard-full-list";
import is_it_on_main from "./is-it-on-main";
import migrations_what_for from "./migrations-what-for";
import question_among_edits from "./question-among-edits";
import question_not_understood from "./question-not-understood";
import which_tabs from "./which-tabs";

import type { FleetCase } from "../../case";

export const CASES: readonly FleetCase[] = [
  approved_small_choice,
  guard_full_list,
  is_it_on_main,
  migrations_what_for,
  question_among_edits,
  question_not_understood,
  which_tabs,
];
