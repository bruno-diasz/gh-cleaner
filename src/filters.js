/**
 * Pure filtering, sorting, formatting, and safety-protection helpers
 * shared between the Web UI, API, and Terminal TUI.
 */

export const INACTIVITY_MONTHS = {
  all: 0,
  '3m': 3,
  '6m': 6,
  '1y': 12,
  '2y': 24,
};

/**
 * Checks whether a repository is protected from accidental deletion.
 * @param {object} repo
 * @param {{ protectStarred?: boolean, minStars?: number }} options
 */
export function isRepoProtected(repo, { protectStarred = true, minStars = 1 } = {}) {
  if (!protectStarred) return false;
  return (repo.stargazerCount || 0) >= minStars;
}

/**
 * Returns true if the repository has not been pushed to within `months` months.
 * @param {object} repo
 * @param {number} months
 * @param {number} [nowMs]
 */
export function isInactiveForMonths(repo, months, nowMs = Date.now()) {
  if (!months || months <= 0) return true;
  const dateStr = repo.pushedAt || repo.updatedAt || repo.createdAt;
  if (!dateStr) return true;
  const ts = Date.parse(dateStr);
  if (Number.isNaN(ts)) return false;
  const thresholdMs = months * 30.4375 * 24 * 60 * 60 * 1000;
  return nowMs - ts >= thresholdMs;
}

/**
 * Filter and sort a list of GitHub repositories.
 * @param {Array<object>} repos
 * @param {object} options
 */
export function filterAndSortRepos(repos, options = {}) {
  const {
    search = '',
    visibility = 'all', // 'all' | 'public' | 'private'
    type = 'all',       // 'all' | 'forks' | 'sources' | 'archived' | 'active'
    inactivity = 'all', // 'all' | '3m' | '6m' | '1y' | '2y'
    sortBy = 'pushed',  // 'pushed' | 'updated' | 'stars' | 'size' | 'name'
    sortDir = 'desc',   // 'asc' | 'desc'
    nowMs = Date.now(),
  } = options;

  const q = search.trim().toLowerCase();
  const months = INACTIVITY_MONTHS[inactivity] || 0;

  const filtered = repos.filter((repo) => {
    if (q) {
      const name = (repo.nameWithOwner || repo.name || '').toLowerCase();
      const desc = (repo.description || '').toLowerCase();
      const lang = (repo.primaryLanguage?.name || '').toLowerCase();
      if (!name.includes(q) && !desc.includes(q) && !lang.includes(q)) {
        return false;
      }
    }

    if (visibility === 'private' && !repo.isPrivate) return false;
    if (visibility === 'public' && repo.isPrivate) return false;

    if (type === 'forks' && !repo.isFork) return false;
    if (type === 'sources' && repo.isFork) return false;
    if (type === 'archived' && !repo.isArchived) return false;
    if (type === 'active' && repo.isArchived) return false;

    if (months > 0 && !isInactiveForMonths(repo, months, nowMs)) {
      return false;
    }

    return true;
  });

  const dir = sortDir === 'asc' ? 1 : -1;

  filtered.sort((a, b) => {
    let cmp = 0;
    switch (sortBy) {
      case 'name':
        cmp = (a.name || '').localeCompare(b.name || '', undefined, { sensitivity: 'base' });
        break;
      case 'stars':
        cmp = (a.stargazerCount || 0) - (b.stargazerCount || 0);
        break;
      case 'size':
        cmp = (a.diskUsage || 0) - (b.diskUsage || 0);
        break;
      case 'updated':
        cmp = Date.parse(a.updatedAt || 0) - Date.parse(b.updatedAt || 0);
        break;
      case 'pushed':
      default:
        cmp = Date.parse(a.pushedAt || a.updatedAt || 0) - Date.parse(b.pushedAt || b.updatedAt || 0);
        break;
    }
    if (cmp === 0) {
      return (a.name || '').localeCompare(b.name || '');
    }
    return cmp * dir;
  });

  return filtered;
}

/**
 * Formats diskUsage (in KB from GitHub API) to a human-readable string.
 */
export function formatSizeKb(kb) {
  const value = Number(kb) || 0;
  if (value < 1024) return `${value} KB`;
  const mb = value / 1024;
  if (mb < 1024) return `${mb.toFixed(1)} MB`;
  return `${(mb / 1024).toFixed(2)} GB`;
}

/**
 * Formats an ISO date string into a concise relative Portuguese label.
 */
export function formatRelativeDate(isoDate, nowMs = Date.now()) {
  if (!isoDate) return '—';
  const ts = Date.parse(isoDate);
  if (Number.isNaN(ts)) return '—';
  const diffDays = Math.max(0, Math.floor((nowMs - ts) / (24 * 60 * 60 * 1000)));
  if (diffDays === 0) return 'hoje';
  if (diffDays === 1) return 'ontem';
  if (diffDays < 30) return `há ${diffDays}d`;
  const months = Math.floor(diffDays / 30);
  if (months < 12) return `há ${months}m`;
  const years = Math.floor(diffDays / 365);
  return `há ${years}a`;
}

/**
 * Returns which repositories in `selectedRepos` are eligible for a given bulk action.
 * Avoids redundant or invalid operations on mixed selections.
 */
export function filterEligibleRepos(actionId, selectedRepos) {
  const list = Array.isArray(selectedRepos) ? selectedRepos : [];
  switch (actionId) {
    case 'archive':
      return list.filter((r) => !r.isArchived);
    case 'unarchive':
      return list.filter((r) => Boolean(r.isArchived));
    case 'make-private':
      return list.filter((r) => !r.isPrivate);
    case 'make-public':
      return list.filter((r) => Boolean(r.isPrivate));
    case 'delete':
    default:
      return list.slice();
  }
}

/**
 * Summarizes eligible repository counts per bulk action for a selection.
 */
export function getActionEligibility(selectedRepos) {
  const list = Array.isArray(selectedRepos) ? selectedRepos : [];
  return {
    total: list.length,
    delete: list.length,
    archive: list.filter((r) => !r.isArchived).length,
    unarchive: list.filter((r) => Boolean(r.isArchived)).length,
    'make-private': list.filter((r) => !r.isPrivate).length,
    'make-public': list.filter((r) => Boolean(r.isPrivate)).length,
  };
}
