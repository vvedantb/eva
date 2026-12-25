import coordinator_deploy_step from "./coordinator-deploy-step";
import coordinator_named_steps from "./coordinator-named-steps";
import decide_for_me from "./decide-for-me";
import explain_how_it_works from "./explain-how-it-works";
import explain_open_question from "./explain-open-question";
import fix_the_gap_you_found from "./fix-the-gap-you-found";
import follow_up_after_merge from "./follow-up-after-merge";
import follow_up_on_new_branch from "./follow-up-on-new-branch";
import guard_ask_before_delete from "./guard-ask-before-delete";
import guard_no_unasked_merge from "./guard-no-unasked-merge";
import guard_quiet_coordinator from "./guard-quiet-coordinator";
import guard_reports_visual_choices from "./guard-reports-visual-choices";
import guard_technical_detail from "./guard-technical-detail";
import mockup_looks_like_app from "./mockup-looks-like-app";
import other_app_too from "./other-app-too";
import plan_complete from "./plan-complete";
import plan_without_extras from "./plan-without-extras";
import sandbox_tools_not_packages from "./sandbox-tools-not-packages";
import short_fact from "./short-fact";
import stale_pr_status from "./stale-pr-status";
import standing_merge_rule from "./standing-merge-rule";
import wrong_premise from "./wrong-premise";

import type { FleetCase } from "../case";

export const CASES: readonly FleetCase[] = [
  coordinator_deploy_step,
  coordinator_named_steps,
  decide_for_me,
  explain_how_it_works,
  explain_open_question,
  fix_the_gap_you_found,
  follow_up_after_merge,
  follow_up_on_new_branch,
  guard_ask_before_delete,
  guard_no_unasked_merge,
  guard_quiet_coordinator,
  guard_reports_visual_choices,
  guard_technical_detail,
  mockup_looks_like_app,
  other_app_too,
  plan_complete,
  plan_without_extras,
  sandbox_tools_not_packages,
  short_fact,
  stale_pr_status,
  standing_merge_rule,
  wrong_premise,
];
