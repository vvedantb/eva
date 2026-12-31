export {
  list,
  get,
  getByNumId,
  create,
  update,
  remove,
} from "./_automations/crud";

export {
  triggerAutomation,
  runNow,
  startEventRun,
} from "./_automations/triggers";

export {
  listSystemAutomations,
  installSystemAutomation,
  uninstallSystemAutomation,
} from "./_automations/systemInstall";

export {
  hasActiveRun,
  listRuns,
  runActivity,
  acknowledgeRun,
  countUnreadAll,
  getAutomationData,
  getRunForTriage,
  setFindingsTriage,
  updateRunStatus,
  clearRunWorkflow,
  cancelRun,
} from "./_automations/runs";

export {
  getAlertWebhook,
  rotateAlertSecret,
} from "./_automations/alertWebhook";

export {
  getRunForEmail,
  previewRunEmail,
  updateRunEmail,
  sendRunEmail,
  discardRunEmail,
  finishRunEmail,
  resendRunEmail,
} from "./_automations/email";

export {
  startVideoAfterRun,
  makeRunVideo,
  stopRunVideo,
  setRunVideoPublished,
  finishRunVideo,
} from "./_automations/video";

export {
  createTasksFromFindings,
  autoStartTask,
} from "./_automations/findings";
