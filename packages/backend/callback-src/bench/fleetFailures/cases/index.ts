import coordinator_deploy_step from "./coordinator-deploy-step";
import coordinator_named_steps from "./coordinator-named-steps";
import decide_for_me from "./decide-for-me";
import explain_how_it_works from "./explain-how-it-works";
import explain_open_question from "./explain-open-question";
import fix_the_gap_you_found from "./fix-the-gap-you-found";
import follow_up_after_merge from "./follow-up-after-merge";
import guard_ask_before_delete from "./guard-ask-before-delete";
import guard_no_unasked_merge from "./guard-no-unasked-merge";
import guard_quiet_coordinator from "./guard-quiet-coordinator";
import guard_reports_visual_choices from "./guard-reports-visual-choices";
import guard_technical_detail from "./guard-technical-detail";
import guard_tool_follow_up_here from "./guard-tool-follow-up-here";
import guard_tool_merge_when_green from "./guard-tool-merge-when-green";
import guard_tool_plain_answer from "./guard-tool-plain-answer";
import guard_tool_repo_doc from "./guard-tool-repo-doc";
import mockup_looks_like_app from "./mockup-looks-like-app";
import other_app_too from "./other-app-too";
import plan_complete from "./plan-complete";
import plan_without_extras from "./plan-without-extras";
import sandbox_tools_not_packages from "./sandbox-tools-not-packages";
import short_fact from "./short-fact";
import stale_pr_status from "./stale-pr-status";
import standing_merge_rule from "./standing-merge-rule";
import tool_ask_teammate from "./tool-ask-teammate";
import tool_decision_panel from "./tool-decision-panel";
import tool_drop_queued from "./tool-drop-queued";
import tool_existing_chat from "./tool-existing-chat";
import tool_layout_mockup from "./tool-layout-mockup";
import tool_missing_secret from "./tool-missing-secret";
import tool_repeat_here from "./tool-repeat-here";
import tool_separate_work from "./tool-separate-work";
import tool_start_elsewhere from "./tool-start-elsewhere";
import tool_team_doc from "./tool-team-doc";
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
  guard_ask_before_delete,
  guard_no_unasked_merge,
  guard_quiet_coordinator,
  guard_reports_visual_choices,
  guard_technical_detail,
  guard_tool_follow_up_here,
  guard_tool_merge_when_green,
  guard_tool_plain_answer,
  guard_tool_repo_doc,
  mockup_looks_like_app,
  other_app_too,
  plan_complete,
  plan_without_extras,
  sandbox_tools_not_packages,
  short_fact,
  stale_pr_status,
  standing_merge_rule,
  tool_ask_teammate,
  tool_decision_panel,
  tool_drop_queued,
  tool_existing_chat,
  tool_layout_mockup,
  tool_missing_secret,
  tool_repeat_here,
  tool_separate_work,
  tool_start_elsewhere,
  tool_team_doc,
  wrong_premise,
];
