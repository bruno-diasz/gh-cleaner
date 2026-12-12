import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildCommandSpec,
  executeBulkAction,
  listRepos,
  parseAuthStatus,
  parseDeviceCodeOutput,
  resetDemoStore,
  validateRepoName,
} from '../src/gh.js';

test('validateRepoName accepts valid owner/repo and rejects unsafe strings', () => {
  assert.doesNotThrow(() => validateRepoName('octocat/hello-world.js'));
  assert.throws(() => validateRepoName('octocat/bad; rm -rf /'));
  assert.throws(() => validateRepoName('no-slash'));
});

test('buildCommandSpec generates expected gh CLI commands', () => {
  assert.equal(
    buildCommandSpec('delete', 'user/repo-a').displayCommand,
    'gh repo delete user/repo-a --yes'
  );
  assert.equal(
    buildCommandSpec('archive', 'user/repo-a').displayCommand,
    'gh repo archive user/repo-a --yes'
  );
  assert.equal(
    buildCommandSpec('make-private', 'user/repo-a').displayCommand,
    'gh repo edit user/repo-a --visibility private --accept-visibility-change-consequences'
  );
});

test('parseAuthStatus detects username and delete_repo scope', () => {
  const sample = `
github.com
  ✓ Logged in to github.com account bruno-dias (keyring)
  - Active account: true
  - Token scopes: 'gist', 'read:org', 'repo', 'delete_repo'
`;
  const parsed = parseAuthStatus(sample);
  assert.equal(parsed.authenticated, true);
  assert.equal(parsed.username, 'bruno-dias');
  assert.equal(parsed.hasDeleteScope, true);

  const withoutDelete = parseAuthStatus(`
github.com
  ✓ Logged in to github.com account bruno-dias (keyring)
  - Token scopes: 'gist', 'repo'
`);
  assert.equal(withoutDelete.authenticated, true);
  assert.equal(withoutDelete.hasDeleteScope, false);

  const multiAccount = parseAuthStatus(`
github.com
  ✓ Logged in to github.com account old-user (keyring)
  - Active account: false
  - Token scopes: 'repo'
  ✓ Logged in to github.com account active-user (keyring)
  - Active account: true
  - Token scopes: 'repo', 'delete_repo'
`);
  assert.equal(multiAccount.username, 'active-user');
  assert.equal(multiAccount.hasDeleteScope, true);

  const fineGrained = parseAuthStatus(`
github.com
  ✓ Logged in to github.com account fg-user (GH_TOKEN)
  - Active account: true
  - Token scopes: none
`);
  assert.equal(fineGrained.username, 'fg-user');
  assert.equal(fineGrained.scopesKnown, false);
  assert.equal(fineGrained.hasDeleteScope, true);
});

test('parseDeviceCodeOutput extracts one-time code and verification URL', () => {
  const sample = `
! First copy your one-time code: AB12-CD34
Press Enter to open https://github.com/login/device in your browser...
`;
  const parsed = parseDeviceCodeOutput(sample);
  assert.equal(parsed.code, 'AB12-CD34');
  assert.equal(parsed.url, 'https://github.com/login/device');

  const ansiSample = '! First copy your one-time code: \x1b[1mEF56-GH78\x1b[0m\nhttps://github.com/login/device\n';
  const parsedAnsi = parseDeviceCodeOutput(ansiSample);
  assert.equal(parsedAnsi.code, 'EF56-GH78');

  const parensSample =
    '! One-time code (B830-320E) copied to clipboard\nOpen this URL to continue in your web browser: https://github.com/login/device\n';
  const parsedParens = parseDeviceCodeOutput(parensSample);
  assert.equal(parsedParens.code, 'B830-320E');
  assert.equal(parsedParens.url, 'https://github.com/login/device');
});

test('executeBulkAction supports dry-run and demo mutations', async () => {
  resetDemoStore();
  const initial = await listRepos({ demo: true });
  const target = initial[1].nameWithOwner;

  const dryReport = await executeBulkAction({
    actionId: 'delete',
    repos: [target],
    dryRun: true,
    demo: true,
  });
  assert.equal(dryReport.succeeded, 1);
  assert.equal(dryReport.failed, 0);
  assert.match(dryReport.results[0].message, /\[SIMULAÇÃO\]/);

  // Still present after dry-run
  const afterDry = await listRepos({ demo: true });
  assert.equal(afterDry.length, initial.length);

  // Real demo deletion removes it from demo store
  const realDemo = await executeBulkAction({
    actionId: 'delete',
    repos: [target],
    dryRun: false,
    demo: true,
  });
  assert.equal(realDemo.succeeded, 1);
  const afterDelete = await listRepos({ demo: true });
  assert.equal(afterDelete.length, initial.length - 1);
});
