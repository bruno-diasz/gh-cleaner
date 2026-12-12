const DAY_MS = 24 * 60 * 60 * 1000;

const TEST_NAME_RE =
  /(?:^|[-_.])(test|teste|testes|demo|sandbox|playground|poc|tmp|temp|scratch|hello[-_]?world|learning|learn|curso|aula|aulas|exercicio|exercicios|estudo|estudos|sample|example|examples|draft|wip)(?:$|[-_.\d])/i;

/**
 * Evaluates whether a repository looks like a throwaway, test, empty, or
 * abandoned repo that is a strong candidate for cleanup.
 *
 * Returns `null` when the repo should NOT be recommended, or an object with
 * `{ score, suggestedAction, reasons }`.
 */
export function analyzeRepoRecommendation(repo, nowMs = Date.now()) {
  if (!repo) return null;

  // Hard safety brakes: never recommend repos with community engagement or templates
  if ((repo.stargazerCount || 0) > 0) return null;
  if ((repo.forkCount || 0) > 0) return null;
  if (repo.isTemplate) return null;

  const pushedTs = Date.parse(repo.pushedAt || repo.updatedAt || repo.createdAt || '');
  const createdTs = Date.parse(repo.createdAt || '');
  const inactiveDays = Number.isNaN(pushedTs) ? 0 : Math.max(0, (nowMs - pushedTs) / DAY_MS);

  // Never recommend recently active repos (last 60 days)
  if (inactiveDays < 60) return null;

  const lifespanDays =
    !Number.isNaN(pushedTs) && !Number.isNaN(createdTs)
      ? Math.max(0, (pushedTs - createdTs) / DAY_MS)
      : null;

  let score = 0;
  const reasons = [];

  const isTestName = TEST_NAME_RE.test(repo.name || '');
  if (isTestName) {
    score += 3;
    reasons.push('Nome de teste/estudo');
  }

  const diskKb = Number(repo.diskUsage) || 0;
  if (diskKb <= 5 && !repo.primaryLanguage) {
    score += 3;
    reasons.push('Quase vazio');
  } else if (diskKb <= 5) {
    score += 2;
    reasons.push('Muito pequeno');
  }

  const isOneShot = lifespanDays !== null && lifespanDays <= 2 && inactiveDays >= 90;
  if (isOneShot) {
    score += 3;
    reasons.push('Abandonado no início');
  }

  if (repo.isFork && inactiveDays >= 180) {
    score += 3;
    reasons.push('Fork inativo');
  }

  if (inactiveDays >= 730) {
    score += 3;
    reasons.push('Inativo há > 2a');
  } else if (inactiveDays >= 365) {
    score += 2;
    reasons.push('Inativo há > 1a');
  } else if (inactiveDays >= 180) {
    score += 1;
    reasons.push('Inativo há > 6m');
  }

  const hasDescription = Boolean(repo.description && repo.description.trim());
  if (!hasDescription) {
    score += 1;
  }

  // Protect real projects with longer development history from false-positive delete recommendations
  const hasLongHistory = lifespanDays !== null && lifespanDays >= 30;
  if (hasLongHistory && !repo.isFork && !isTestName) {
    score -= 2;
  }

  if (score < 4) return null;

  if (reasons.length === 0) {
    reasons.push('Sem atividade recente');
  }

  const suggestedAction =
    hasLongHistory && !repo.isFork && !isTestName && !repo.isArchived ? 'archive' : 'delete';

  return {
    score,
    suggestedAction,
    reasons: reasons.slice(0, 3),
  };
}

export function attachRecommendations(repos, nowMs = Date.now()) {
  if (!Array.isArray(repos)) return [];
  return repos.map((repo) => ({
    ...repo,
    recommendation: analyzeRepoRecommendation(repo, nowMs),
  }));
}

