import test from 'node:test';
import assert from 'node:assert/strict';
import {
  filterAndSortRepos,
  filterEligibleRepos,
  formatRelativeDate,
  formatSizeKb,
  getActionEligibility,
  isInactiveForMonths,
  isRepoProtected,
} from '../src/filters.js';

const NOW = Date.parse('2026-12-11T12:00:00Z');

const SAMPLE_REPOS = [
  {
    name: 'alpha-fork',
    nameWithOwner: 'user/alpha-fork',
    description: 'Old forked experiment',
    isPrivate: false,
    isFork: true,
    isArchived: false,
    stargazerCount: 0,
    diskUsage: 5000,
    primaryLanguage: { name: 'JavaScript' },
    pushedAt: '2024-01-01T00:00:00Z',
  },
  {
    name: 'beta-prod',
    nameWithOwner: 'user/beta-prod',
    description: 'Main SaaS product',
    isPrivate: true,
    isFork: false,
    isArchived: false,
    stargazerCount: 12,
    diskUsage: 20480,
    primaryLanguage: { name: 'TypeScript' },
    pushedAt: '2026-12-09T00:00:00Z',
  },
  {
    name: 'gamma-old',
    nameWithOwner: 'user/gamma-old',
    description: 'Archived portfolio',
    isPrivate: false,
    isFork: false,
    isArchived: true,
    stargazerCount: 2,
    diskUsage: 512,
    primaryLanguage: { name: 'HTML' },
    pushedAt: '2025-05-01T00:00:00Z',
  },
];

test('isRepoProtected protects starred repos by default', () => {
  assert.equal(isRepoProtected(SAMPLE_REPOS[0]), false);
  assert.equal(isRepoProtected(SAMPLE_REPOS[1]), true);
  assert.equal(isRepoProtected(SAMPLE_REPOS[1], { protectStarred: false }), false);
});

test('filterAndSortRepos filters by search, visibility, type, and inactivity', () => {
  const forks = filterAndSortRepos(SAMPLE_REPOS, { type: 'forks', nowMs: NOW });
  assert.deepEqual(forks.map((r) => r.name), ['alpha-fork']);

  const privates = filterAndSortRepos(SAMPLE_REPOS, { visibility: 'private', nowMs: NOW });
  assert.deepEqual(privates.map((r) => r.name), ['beta-prod']);

  const archived = filterAndSortRepos(SAMPLE_REPOS, { type: 'archived', nowMs: NOW });
  assert.deepEqual(archived.map((r) => r.name), ['gamma-old']);

  const inactive1y = filterAndSortRepos(SAMPLE_REPOS, { inactivity: '1y', nowMs: NOW });
  assert.deepEqual(inactive1y.map((r) => r.name), ['gamma-old', 'alpha-fork']);

  const search = filterAndSortRepos(SAMPLE_REPOS, { search: 'typescript', nowMs: NOW });
  assert.deepEqual(search.map((r) => r.name), ['beta-prod']);
});

test('filterAndSortRepos sorts by size, stars, and name', () => {
  const bySize = filterAndSortRepos(SAMPLE_REPOS, { sortBy: 'size', sortDir: 'desc' });
  assert.deepEqual(bySize.map((r) => r.name), ['beta-prod', 'alpha-fork', 'gamma-old']);

  const byStarsAsc = filterAndSortRepos(SAMPLE_REPOS, { sortBy: 'stars', sortDir: 'asc' });
  assert.deepEqual(byStarsAsc.map((r) => r.name), ['alpha-fork', 'gamma-old', 'beta-prod']);

  const byNameAsc = filterAndSortRepos(SAMPLE_REPOS, { sortBy: 'name', sortDir: 'asc' });
  assert.deepEqual(byNameAsc.map((r) => r.name), ['alpha-fork', 'beta-prod', 'gamma-old']);
});

test('formatSizeKb and formatRelativeDate format values cleanly', () => {
  assert.equal(formatSizeKb(512), '512 KB');
  assert.equal(formatSizeKb(2048), '2.0 MB');
  assert.equal(formatRelativeDate('2026-12-11T10:00:00Z', NOW), 'hoje');
  assert.equal(formatRelativeDate('2026-12-10T10:00:00Z', NOW), 'ontem');
  assert.equal(isInactiveForMonths(SAMPLE_REPOS[0], 12, NOW), true);
  assert.equal(isInactiveForMonths(SAMPLE_REPOS[1], 12, NOW), false);
});

test('getActionEligibility and filterEligibleRepos respect archive & visibility states', () => {
  // Single active public repo: only archive, make-private, delete are eligible
  const singleActive = getActionEligibility([SAMPLE_REPOS[0]]);
  assert.equal(singleActive.archive, 1);
  assert.equal(singleActive.unarchive, 0);
  assert.equal(singleActive['make-private'], 1);
  assert.equal(singleActive['make-public'], 0);

  // Single archived public repo: only unarchive, make-private, delete are eligible
  const singleArchived = getActionEligibility([SAMPLE_REPOS[2]]);
  assert.equal(singleArchived.archive, 0);
  assert.equal(singleArchived.unarchive, 1);

  // Mixed selection (2 active + 1 archived, 2 public + 1 private)
  const mixed = getActionEligibility(SAMPLE_REPOS);
  assert.equal(mixed.archive, 2);
  assert.equal(mixed.unarchive, 1);
  assert.equal(mixed['make-private'], 2);
  assert.equal(mixed['make-public'], 1);

  assert.deepEqual(
    filterEligibleRepos('archive', SAMPLE_REPOS).map((r) => r.name),
    ['alpha-fork', 'beta-prod']
  );
  assert.deepEqual(
    filterEligibleRepos('unarchive', SAMPLE_REPOS).map((r) => r.name),
    ['gamma-old']
  );
  assert.deepEqual(
    filterEligibleRepos('make-public', SAMPLE_REPOS).map((r) => r.name),
    ['beta-prod']
  );
});
