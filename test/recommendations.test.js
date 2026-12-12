import test from 'node:test';
import assert from 'node:assert/strict';
import { analyzeRepoRecommendation, attachRecommendations } from '../src/recommendations.js';

const NOW = Date.parse('2026-12-11T12:00:00Z');

test('analyzeRepoRecommendation flags throwaway test repos, empty repos, and old forks', () => {
  const testRepo = analyzeRepoRecommendation(
    {
      name: 'teste-react-poc',
      description: '',
      isFork: false,
      isArchived: false,
      isTemplate: false,
      stargazerCount: 0,
      forkCount: 0,
      diskUsage: 120,
      primaryLanguage: { name: 'JavaScript' },
      createdAt: '2026-06-01T10:00:00Z',
      pushedAt: '2026-06-01T14:00:00Z',
    },
    NOW
  );
  assert.ok(testRepo);
  assert.equal(testRepo.suggestedAction, 'delete');
  assert.ok(testRepo.reasons.includes('Nome de teste/estudo'));
  assert.ok(testRepo.reasons.includes('Abandonado no início'));

  const emptyRepo = analyzeRepoRecommendation(
    {
      name: 'my-idea',
      description: '',
      isFork: false,
      isArchived: false,
      isTemplate: false,
      stargazerCount: 0,
      forkCount: 0,
      diskUsage: 2,
      primaryLanguage: null,
      createdAt: '2026-01-10T10:00:00Z',
      pushedAt: '2026-01-10T10:05:00Z',
    },
    NOW
  );
  assert.ok(emptyRepo);
  assert.ok(emptyRepo.reasons.includes('Quase vazio'));

  const oldFork = analyzeRepoRecommendation(
    {
      name: 'awesome-lib',
      description: 'Forked library',
      isFork: true,
      isArchived: false,
      isTemplate: false,
      stargazerCount: 0,
      forkCount: 0,
      diskUsage: 4200,
      primaryLanguage: { name: 'TypeScript' },
      createdAt: '2024-02-01T00:00:00Z',
      pushedAt: '2024-02-01T00:00:00Z',
    },
    NOW
  );
  assert.ok(oldFork);
  assert.ok(oldFork.reasons.includes('Fork inativo'));
});

test('analyzeRepoRecommendation respects safety brakes (stars, forks, templates, recent push, real history)', () => {
  // Starred repo is never recommended
  assert.equal(
    analyzeRepoRecommendation(
      {
        name: 'teste-antigo',
        stargazerCount: 1,
        forkCount: 0,
        diskUsage: 2,
        createdAt: '2023-01-01T00:00:00Z',
        pushedAt: '2023-01-01T00:00:00Z',
      },
      NOW
    ),
    null
  );

  // Recently active test repo is not recommended
  assert.equal(
    analyzeRepoRecommendation(
      {
        name: 'teste-novo',
        stargazerCount: 0,
        forkCount: 0,
        diskUsage: 2,
        createdAt: '2026-12-01T00:00:00Z',
        pushedAt: '2026-12-05T00:00:00Z',
      },
      NOW
    ),
    null
  );

  // Real project with multi-month history and description is not falsely flagged
  assert.equal(
    analyzeRepoRecommendation(
      {
        name: 'finance-app',
        description: 'Personal finance dashboard',
        isFork: false,
        stargazerCount: 0,
        forkCount: 0,
        diskUsage: 5400,
        primaryLanguage: { name: 'TypeScript' },
        createdAt: '2024-01-01T00:00:00Z',
        pushedAt: '2025-06-01T00:00:00Z',
      },
      NOW
    ),
    null
  );

  // Backup repos (e.g. obsidian-backup) must not be flagged as test repos
  const backupRec = analyzeRepoRecommendation(
    {
      name: 'obsidian-backup',
      description: '',
      isFork: false,
      stargazerCount: 0,
      forkCount: 0,
      diskUsage: 800,
      primaryLanguage: null,
      createdAt: '2025-01-01T00:00:00Z',
      pushedAt: '2026-08-01T00:00:00Z',
    },
    NOW
  );
  assert.equal(backupRec, null);
});

test('attachRecommendations enriches repo array without mutating originals', () => {
  const input = [
    {
      name: 'demo-tmp',
      stargazerCount: 0,
      forkCount: 0,
      diskUsage: 1,
      createdAt: '2025-01-01T00:00:00Z',
      pushedAt: '2025-01-01T01:00:00Z',
    },
  ];
  const enriched = attachRecommendations(input, NOW);
  assert.equal(enriched.length, 1);
  assert.ok(enriched[0].recommendation);
  assert.equal(input[0].recommendation, undefined);
});

