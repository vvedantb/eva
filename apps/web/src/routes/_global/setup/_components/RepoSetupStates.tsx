import { Button, Spinner, EmptyState } from "@vvedantb/ui";
import { IconBrandGithub } from "@tabler/icons-react";
import { Container } from "@/lib/components/ui/Container";

const GITHUB_INSTALLATIONS_URL = "https://github.com/settings/installations";

export function RepoSetupLoading() {
  return (
    <Container>
      <div className="flex flex-col items-center justify-center py-20">
        <Spinner size="lg" className="mb-4" />
        <p className="text-muted-foreground">Loading codebases...</p>
      </div>
    </Container>
  );
}

export function RepoSetupNeedsAuth({
  authorizing,
  error,
  onAuthorize,
  onCancel,
}: {
  authorizing: boolean;
  error: string | null;
  onAuthorize: () => void;
  onCancel: () => void;
}) {
  return (
    <Container>
      <div className="max-w-md mx-auto py-20 text-center">
        <h1 className="text-xl font-medium text-foreground mb-2">
          Connect your GitHub account
        </h1>
        <p className="text-sm text-muted-foreground mb-6">
          Eva needs to confirm you can access this installation before adding
          its codebases.
        </p>
        <div className="flex flex-col sm:flex-row gap-2 justify-center">
          <Button onClick={onAuthorize} disabled={authorizing}>
            {authorizing ? "Redirecting..." : "Continue with GitHub"}
          </Button>
          <Button variant="secondary" onClick={onCancel}>
            Cancel
          </Button>
        </div>
        {error ? (
          <p className="text-destructive text-sm mt-4">{error}</p>
        ) : null}
      </div>
    </Container>
  );
}

export function RepoSetupError({
  error,
  onBack,
}: {
  error: string;
  onBack: () => void;
}) {
  return (
    <Container>
      <div className="flex flex-col items-center justify-center py-20">
        <p className="text-destructive mb-4">{error}</p>
        <Button variant="secondary" onClick={onBack}>
          Back to Codebases
        </Button>
      </div>
    </Container>
  );
}

export function RepoSetupEmpty() {
  return (
    <Container>
      <EmptyState.Root>
        <EmptyState.Icon icon={IconBrandGithub} size={24} />
        <EmptyState.Title>
          This installation has no repositories Eva can see
        </EmptyState.Title>
        <EmptyState.Description>
          Grant the Eva GitHub App access to repositories, then come back here.
        </EmptyState.Description>
        <EmptyState.Actions>
          {
            <Button asChild className="mt-6">
              <a
                href={GITHUB_INSTALLATIONS_URL}
                target="_blank"
                rel="noopener noreferrer"
              >
                Manage GitHub access
              </a>
            </Button>
          }
        </EmptyState.Actions>
      </EmptyState.Root>
    </Container>
  );
}
