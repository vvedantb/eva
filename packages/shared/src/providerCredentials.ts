import {
  PROVIDER_CONFIG_KEY,
  PROVIDER_PRIMARY_AUTH_KEY,
  type AIProvider,
} from "@eva/backend";

export interface CredentialFieldSpec {
  key: string;
  label: string;
  required: boolean;
  multiline?: boolean;
  placeholder?: string;
}

export const PROVIDER_CREDENTIAL_FIELDS: Record<
  AIProvider,
  ReadonlyArray<CredentialFieldSpec>
> = {
  claude: [
    {
      key: PROVIDER_PRIMARY_AUTH_KEY.claude,
      label: "OAuth token",
      required: true,
      placeholder: "sk-ant-oat...",
    },
  ],
  cursor: [
    {
      key: PROVIDER_PRIMARY_AUTH_KEY.cursor,
      label: "API key",
      required: true,
      placeholder: "key_...",
    },
  ],
  codex: [
    {
      key: PROVIDER_PRIMARY_AUTH_KEY.codex,
      label: "auth.json",
      required: true,
      multiline: true,
      placeholder: '{"OPENAI_API_KEY":"sk-..."}',
    },
    {
      key: PROVIDER_CONFIG_KEY.codex,
      label: "config.toml (optional)",
      required: false,
      multiline: true,
    },
  ],
  opencode: [
    {
      key: PROVIDER_PRIMARY_AUTH_KEY.opencode,
      label: "auth.json",
      required: true,
      multiline: true,
    },
    {
      key: PROVIDER_CONFIG_KEY.opencode,
      label: "config.json (optional)",
      required: false,
      multiline: true,
    },
  ],
};

export const ACCOUNT_PROVIDERS: ReadonlyArray<AIProvider> = ["claude", "cursor", "codex", "opencode"];

export function credentialCountLabel(count: number): string {
  return `${count} credential${count !== 1 ? "s" : ""}`;
}
