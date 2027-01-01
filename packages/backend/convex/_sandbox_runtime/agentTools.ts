/**
 * The tools that Eva puts into cloud snapshots and into the image on people's own
 * computers. Both take them from here, so that a chat has the same in each place.
 */
export const SUPABASE_CLI_VERSION = "2.90.0";
export const CODE_SERVER_VERSION = "4.151.0";
export const OPENCODE_VERSION = "1.19.6";
export const PNPM_VERSION = "10.33.4";
export const YARN_VERSION = "1.22.22";
export const CLAUDE_AGENT_SDK_VERSION = "0.3.357";
export const CURSOR_SDK_VERSION = "1.6.0";

export const OPENCODE_PACKAGES = `opencode-ai@${OPENCODE_VERSION} @opencode-ai/sdk@${OPENCODE_VERSION}`;
/** Beside the Claude and Codex command line tools, which Eva updates before a turn. */
export const AGENT_PACKAGES = `@anthropic-ai/claude-agent-sdk@${CLAUDE_AGENT_SDK_VERSION} @cursor/sdk@${CURSOR_SDK_VERSION}`;
/** Each build takes the newest of these. */
export const LATEST_PACKAGES = "agent-browser@latest convex@latest";

const CLAUDE_FOLDER = "/home/eva/.claude";
const MARKETPLACES = [
  { name: "claude-plugins-official", repo: "anthropics/claude-plugins-official" },
  { name: "Dammyjay93", repo: "Dammyjay93/interface-design" },
  { name: "maister-plugins", repo: "SkillPanel/maister" },
].map(({ name, repo }) => ({ repo, folder: `${CLAUDE_FOLDER}/plugins/marketplaces/${name}` }));
const CLAUDE_SETTINGS = {
  enabledPlugins: {
    "frontend-design@claude-plugins-official": true,
    "superpowers@claude-plugins-official": true,
    "context7@claude-plugins-official": true,
    "interface-design@Dammyjay93": true,
    "maister@maister-plugins": true,
  },
};

/** One shell command, safe to run again. */
export const INSTALL_CLAUDE_PLUGINS = [
  `mkdir -p ${CLAUDE_FOLDER}/plugins/marketplaces`,
  ...MARKETPLACES.map(
    ({ repo, folder }) =>
      `{ [ -d ${folder}/.git ] || git clone -q --depth 1 https://github.com/${repo}.git ${folder}; }`,
  ),
  `echo '${JSON.stringify(CLAUDE_SETTINGS)}' > ${CLAUDE_FOLDER}/settings.json`,
].join(" && ");
