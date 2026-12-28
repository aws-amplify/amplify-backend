import { readFile } from 'fs/promises';

/**
 * The subset of the GitHub push event payload that this script reads.
 *
 * See https://docs.github.com/en/webhooks/webhook-events-and-payloads#push
 */
type PushEvent = {
  commits: Array<{
    author: { name: string };
    message: string;
  }>;
};

/**
 * Reads the GitHub event using the GITHUB_EVENT_PATH environment variable.
 * Expects the event payload to be a PushEvent.
 * Returns true if the push event is a version packages commit, false otherwise.
 *
 * See https://docs.github.com/en/actions/learn-github-actions/variables#default-environment-variables
 */
export const isVersionPackagesCommit = async () => {
  const githubPushEventPayload = JSON.parse(
    await readFile(process.env.GITHUB_EVENT_PATH!, 'utf-8'),
  ) as PushEvent;

  const isVersionPackagesCommit =
    githubPushEventPayload.commits.length === 1 &&
    githubPushEventPayload.commits[0].author.name.includes(
      'github-actions[bot]',
    ) &&
    githubPushEventPayload.commits[0].message.includes('Version Packages');
  return isVersionPackagesCommit;
};
