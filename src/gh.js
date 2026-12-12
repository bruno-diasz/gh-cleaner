import { execFile, spawn } from 'node:child_process';
import { promisify } from 'node:util';
import { createDemoRepos } from './demo-data.js';

const execFileAsync = promisify(execFile);

const REPO_NAME_RE = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;

export const ACTIONS = {
  delete: (repo) => ['repo', 'delete', repo, '--yes'],
  archive: (repo) => ['repo', 'archive', repo, '--yes'],
  unarchive: (repo) => ['repo', 'unarchive', repo, '--yes'],
  'make-private': (repo) => [
    'repo',
    'edit',
    repo,
    '--visibility',
    'private',
    '--accept-visibility-change-consequences',
  ],
  'make-public': (repo) => [
    'repo',
    'edit',
    repo,
    '--visibility',
    'public',
    '--accept-visibility-change-consequences',
  ],
};

export function validateRepoName(nameWithOwner) {
  if (typeof nameWithOwner !== 'string' || !REPO_NAME_RE.test(nameWithOwner)) {
    throw new Error(`Nome de repositório inválido: ${String(nameWithOwner)}`);
  }
}

export function buildCommandSpec(actionId, nameWithOwner) {
  const buildArgs = ACTIONS[actionId];
  if (!buildArgs) {
    throw new Error(`Ação desconhecida: ${String(actionId)}`);
  }
  validateRepoName(nameWithOwner);
  const args = buildArgs(nameWithOwner);
  return {
    args,
    displayCommand: `gh ${args.join(' ')}`,
  };
}

function buildGhEnv(extra = {}) {
  const env = { ...process.env, ...extra };
  // An empty GH_TOKEN="" (e.g. from shell/Compose) breaks gh credential storage.
  if (env.GH_TOKEN !== undefined && String(env.GH_TOKEN).trim() === '') {
    delete env.GH_TOKEN;
  }
  return env;
}

async function runGh(args, { maxBuffer = 20 * 1024 * 1024 } = {}) {
  try {
    const { stdout, stderr } = await execFileAsync('gh', args, {
      env: buildGhEnv(),
      windowsHide: true,
      maxBuffer,
    });
    return { ok: true, stdout: stdout || '', stderr: stderr || '' };
  } catch (err) {
    if (err.code === 'ENOENT') {
      return {
        ok: false,
        notInstalled: true,
        stdout: '',
        stderr: 'GitHub CLI (gh) não encontrado no PATH.',
      };
    }
    return {
      ok: false,
      notInstalled: false,
      stdout: err.stdout || '',
      stderr: err.stderr || err.message || 'Erro ao executar gh.',
      code: err.code,
    };
  }
}

export function parseAuthStatus(output) {
  const text = output || '';

  // Support multiple accounts: prefer the section marked "Active account: true"
  const blocks = text.split(/(?=Logged in to )/i);
  const activeBlock =
    blocks.find((b) => /Active account:\s*true/i.test(b)) ||
    blocks.find((b) => /Logged in to /i.test(b)) ||
    text;

  const accountMatch =
    activeBlock.match(/Logged in to [^\s]+ account ([^\s(]+)/i) ||
    activeBlock.match(/Logged in to [^\s]+ as ([^\s(]+)/i);
  const username = accountMatch ? accountMatch[1].trim() : null;

  const scopesMatch = activeBlock.match(/Token scopes:\s*(.+)/i);
  const scopesRaw = scopesMatch ? scopesMatch[1].trim() : '';
  const scopes = scopesRaw && !/^none$/i.test(scopesRaw)
    ? scopesRaw
        .split(',')
        .map((s) => s.replace(/['"\r\n]/g, '').trim())
        .filter(Boolean)
    : [];

  // Fine-grained PATs omit or report "none" for classic scopes; only flag missing
  // delete_repo when classic scopes are reported and delete_repo is absent.
  const scopesKnown = scopes.length > 0;
  const hasDeleteScope = scopesKnown ? scopes.includes('delete_repo') : true;

  const authenticated = Boolean(username) || /Logged in to/i.test(activeBlock);

  return {
    authenticated,
    username,
    hasDeleteScope,
    scopesKnown,
    scopes,
  };
}

// In-memory store for demo mode so mutations reflect immediately in the UI
let demoRepoStore = null;

function getDemoStore() {
  if (!demoRepoStore) {
    demoRepoStore = createDemoRepos();
  }
  return demoRepoStore;
}

export function resetDemoStore() {
  demoRepoStore = createDemoRepos();
}

function stripAnsi(text) {
  return String(text || '').replace(/\x1b\[[0-9;]*[A-Za-z]/g, '');
}

export function parseDeviceCodeOutput(text) {
  const raw = stripAnsi(text);
  const urlMatch = raw.match(/(https:\/\/github\.com\/login\/device[^\s]*)/i);
  const codeMatch =
    raw.match(/one-time code[:\s(]+([A-Z0-9]{4}-[A-Z0-9]{4})\)?/i) ||
    (urlMatch ? raw.match(/\b([A-Z0-9]{4}-[A-Z0-9]{4})\b/) : null);
  return {
    code: codeMatch ? codeMatch[1].toUpperCase() : null,
    url: urlMatch ? urlMatch[1] : 'https://github.com/login/device',
  };
}

let activeDeviceLogin = {
  state: 'idle', // 'idle' | 'pending' | 'success' | 'error'
  code: null,
  url: 'https://github.com/login/device',
  message: '',
  child: null,
};

export function getDeviceLoginState() {
  return {
    state: activeDeviceLogin.state,
    code: activeDeviceLogin.code,
    url: activeDeviceLogin.url,
    message: activeDeviceLogin.message,
  };
}

export function cancelDeviceLogin() {
  if (activeDeviceLogin.child) {
    try {
      activeDeviceLogin.child.kill();
    } catch {
      // ignore
    }
    activeDeviceLogin.child = null;
  }
  activeDeviceLogin = {
    state: 'idle',
    code: null,
    url: 'https://github.com/login/device',
    message: '',
    child: null,
  };
  return getDeviceLoginState();
}

export async function startDeviceLogin({ scopes = ['delete_repo'], refresh = false } = {}) {
  cancelDeviceLogin();

  // If already authenticated (e.g. adding delete_repo scope), use `gh auth refresh`
  // so `gh auth login` does not hang on the "already logged in, re-authenticate?" prompt.
  const args = refresh
    ? ['auth', 'refresh', '-h', 'github.com']
    : ['auth', 'login', '-h', 'github.com', '-p', 'https', '-w'];
  for (const s of scopes) {
    args.push('-s', s);
  }

  const noopBrowser = process.platform === 'win32' ? 'cmd /c echo' : 'echo';
  const env = buildGhEnv({
    GH_BROWSER: noopBrowser,
    BROWSER: noopBrowser,
    NO_COLOR: '1',
    CLICOLOR: '0',
  });

  const child = spawn('gh', args, {
    env,
    windowsHide: true,
    stdio: ['pipe', 'pipe', 'pipe'],
  });

  const session = {
    state: 'pending',
    code: null,
    url: 'https://github.com/login/device',
    message: 'Aguardando código do GitHub...',
    child,
  };
  activeDeviceLogin = session;

  let combined = '';
  let sentEnter = false;
  let answeredReauth = false;
  let answeredGitCreds = false;

  return new Promise((resolve) => {
    let resolved = false;
    const finishInitial = () => {
      if (!resolved) {
        resolved = true;
        resolve(getDeviceLoginState());
      }
    };

    const timeout = setTimeout(() => {
      if (activeDeviceLogin !== session) {
        finishInitial();
        return;
      }
      if (!session.code && session.state === 'pending') {
        const cleanOutput = stripAnsi(combined).trim().slice(-300);
        try {
          child.kill();
        } catch {
          // ignore
        }
        session.child = null;
        session.state = 'error';
        session.message = cleanOutput
          ? `Não foi possível gerar o código (${cleanOutput}).`
          : 'Tempo esgotado aguardando resposta do GitHub CLI (gh). Verifique a internet ou use um Personal Access Token abaixo.';
      }
      finishInitial();
    }, 12000);

    const handleChunk = (chunk) => {
      if (activeDeviceLogin !== session) return;
      combined += chunk.toString('utf8');
      const clean = stripAnsi(combined);

      if (!answeredReauth && /re-authenticate\?/i.test(clean)) {
        answeredReauth = true;
        try {
          child.stdin.write('y\n');
        } catch {
          // ignore
        }
      }

      if (!answeredGitCreds && /Authenticate Git with your GitHub credentials\?/i.test(clean)) {
        answeredGitCreds = true;
        try {
          child.stdin.write('y\n');
        } catch {
          // ignore
        }
      }

      const parsed = parseDeviceCodeOutput(clean);
      if (parsed.code) {
        session.code = parsed.code;
        session.url = parsed.url;
        session.message = 'Copie o código e autorize no GitHub.';
        if (!sentEnter) {
          sentEnter = true;
          try {
            child.stdin.write('\n');
          } catch {
            // ignore
          }
        }
        clearTimeout(timeout);
        finishInitial();
      }
    };

    child.stdout.on('data', handleChunk);
    child.stderr.on('data', handleChunk);

    child.on('error', (err) => {
      clearTimeout(timeout);
      if (activeDeviceLogin !== session) {
        finishInitial();
        return;
      }
      session.state = 'error';
      session.child = null;
      session.message =
        err.code === 'ENOENT'
          ? 'GitHub CLI (gh) não encontrado no PATH.'
          : err.message;
      finishInitial();
    });

    child.on('close', (code) => {
      clearTimeout(timeout);
      if (activeDeviceLogin !== session) {
        finishInitial();
        return;
      }
      session.child = null;
      if (code === 0) {
        session.state = 'success';
        session.message = 'Login concluído com sucesso!';
      } else if (session.state !== 'error') {
        session.state = 'error';
        session.message =
          stripAnsi(combined).trim().slice(-300) || `gh auth login encerrou com código ${code}.`;
      }
      finishInitial();
    });
  });
}

export async function loginWithToken(token) {
  const clean = String(token || '').trim();
  if (!clean) {
    throw new Error('Informe um Personal Access Token válido.');
  }

  return new Promise((resolve, reject) => {
    const child = spawn('gh', ['auth', 'login', '--hostname', 'github.com', '--with-token'], {
      env: buildGhEnv(),
      windowsHide: true,
      stdio: ['pipe', 'pipe', 'pipe'],
    });

    let stderr = '';
    child.stderr.on('data', (c) => {
      stderr += c.toString('utf8');
    });

    child.on('error', (err) => {
      if (err.code === 'ENOENT') {
        reject(new Error('GitHub CLI (gh) não encontrado no PATH.'));
      } else {
        reject(err);
      }
    });

    child.on('close', (code) => {
      if (code === 0) {
        resolve({ ok: true });
      } else {
        reject(new Error(stderr.trim() || `Falha ao autenticar com token (código ${code}).`));
      }
    });

    child.stdin.write(`${clean}\n`);
    child.stdin.end();
  });
}

export async function logoutGh({ demo = false } = {}) {
  if (demo) {
    return {
      ok: false,
      message: 'Logout não está disponível no modo demonstração.',
    };
  }

  if (process.env.GH_TOKEN && String(process.env.GH_TOKEN).trim() !== '') {
    return {
      ok: false,
      message:
        'A autenticação atual vem da variável de ambiente GH_TOKEN. Remova GH_TOKEN do ambiente e reinicie para desconectar.',
    };
  }

  const status = await checkGhStatus({ demo: false });
  if (!status.installed) {
    return { ok: false, message: 'GitHub CLI (gh) não encontrado no PATH.' };
  }
  if (!status.authenticated) {
    return { ok: true, message: 'Nenhuma conta estava conectada.' };
  }

  const args = ['auth', 'logout', '-h', 'github.com'];
  if (status.username) {
    args.push('-u', status.username);
  }

  return new Promise((resolve) => {
    const child = spawn('gh', args, {
      env: buildGhEnv(),
      windowsHide: true,
      stdio: ['pipe', 'pipe', 'pipe'],
    });

    let combined = '';
    child.stdout.on('data', (c) => {
      combined += c.toString('utf8');
    });
    child.stderr.on('data', (c) => {
      combined += c.toString('utf8');
    });

    child.on('error', (err) => {
      resolve({
        ok: false,
        message: err.code === 'ENOENT' ? 'GitHub CLI (gh) não encontrado no PATH.' : err.message,
      });
    });

    child.on('close', (code) => {
      if (code === 0) {
        resolve({
          ok: true,
          message: status.username
            ? `Conta @${status.username} desconectada com sucesso.`
            : 'Conta desconectada com sucesso.',
        });
      } else {
        resolve({
          ok: false,
          message: combined.trim() || `Falha ao desconectar (código ${code}).`,
        });
      }
    });

    // Confirm interactive "Are you sure you want to log out? (Y/n)" prompt
    try {
      child.stdin.write('Y\n');
      child.stdin.end();
    } catch {
      // ignore
    }
  });
}

export async function checkGhStatus({ demo = false } = {}) {
  if (demo) {
    return {
      demo: true,
      installed: true,
      authenticated: true,
      username: 'demo-user',
      hasDeleteScope: true,
      scopes: ['repo', 'delete_repo', 'read:org'],
      message: 'Modo demonstração ativo (dados fictícios, nenhuma alteração real no GitHub).',
    };
  }

  const versionRes = await runGh(['--version']);
  if (!versionRes.ok && versionRes.notInstalled) {
    return {
      demo: false,
      installed: false,
      authenticated: false,
      username: null,
      hasDeleteScope: false,
      scopes: [],
      message:
        'GitHub CLI (gh) não foi encontrado no PATH. Instale em https://cli.github.com/ (ou via `winget install --id GitHub.cli`) e rode `gh auth login`.',
    };
  }

  const statusRes = await runGh(['auth', 'status']);
  const combined = `${statusRes.stdout}\n${statusRes.stderr}`;
  const parsed = parseAuthStatus(combined);

  return {
    demo: false,
    installed: true,
    authenticated: statusRes.ok && parsed.authenticated,
    username: parsed.username,
    hasDeleteScope: parsed.hasDeleteScope,
    scopes: parsed.scopes,
    message: statusRes.ok
      ? parsed.hasDeleteScope
        ? 'Conectado ao GitHub CLI com permissão delete_repo.'
        : 'Conectado ao GitHub CLI, mas falta a permissão delete_repo para apagar repositórios. Execute: gh auth refresh -h github.com -s delete_repo'
      : 'GitHub CLI instalado, mas não autenticado. Execute `gh auth login` no terminal.',
    rawStatus: combined.trim(),
  };
}

const REPO_JSON_FIELDS = [
  'name',
  'nameWithOwner',
  'description',
  'url',
  'isPrivate',
  'isFork',
  'isArchived',
  'isTemplate',
  'stargazerCount',
  'forkCount',
  'diskUsage',
  'primaryLanguage',
  'pushedAt',
  'updatedAt',
  'createdAt',
  'visibility',
].join(',');

export async function listRepos({ limit = 1000, demo = false } = {}) {
  if (demo) {
    return getDemoStore().map((r) => ({ ...r }));
  }

  const res = await runGh([
    'repo',
    'list',
    '--limit',
    String(limit),
    '--json',
    REPO_JSON_FIELDS,
  ]);

  if (!res.ok) {
    throw new Error(res.stderr.trim() || 'Falha ao listar repositórios via gh CLI.');
  }

  try {
    return JSON.parse(res.stdout || '[]');
  } catch (err) {
    throw new Error(`Resposta JSON inválida do gh CLI: ${err.message}`);
  }
}

function applyDemoMutation(actionId, nameWithOwner) {
  const store = getDemoStore();
  const idx = store.findIndex((r) => r.nameWithOwner === nameWithOwner);
  if (idx === -1) {
    return { ok: false, message: 'Repositório não encontrado no modo demo.' };
  }
  switch (actionId) {
    case 'delete':
      store.splice(idx, 1);
      return { ok: true, message: '[DEMO] Repositório removido da lista de demonstração.' };
    case 'archive':
      store[idx].isArchived = true;
      return { ok: true, message: '[DEMO] Repositório arquivado.' };
    case 'unarchive':
      store[idx].isArchived = false;
      return { ok: true, message: '[DEMO] Repositório desarquivado.' };
    case 'make-private':
      store[idx].isPrivate = true;
      store[idx].visibility = 'PRIVATE';
      return { ok: true, message: '[DEMO] Visibilidade alterada para PRIVATE.' };
    case 'make-public':
      store[idx].isPrivate = false;
      store[idx].visibility = 'PUBLIC';
      return { ok: true, message: '[DEMO] Visibilidade alterada para PUBLIC.' };
    default:
      return { ok: false, message: `Ação desconhecida: ${actionId}` };
  }
}

/**
 * Executes a bulk action across multiple repositories sequentially
 * (to respect GitHub API rate limits and emit clean progress updates).
 */
export async function executeBulkAction({
  actionId,
  repos,
  dryRun = false,
  demo = false,
  onProgress,
}) {
  if (!Array.isArray(repos) || repos.length === 0) {
    return { actionId, dryRun, demo, results: [], succeeded: 0, failed: 0 };
  }

  const results = [];
  let succeeded = 0;
  let failed = 0;

  for (let i = 0; i < repos.length; i++) {
    const repoName = repos[i];
    let spec;
    try {
      spec = buildCommandSpec(actionId, repoName);
    } catch (err) {
      const entry = {
        repo: repoName,
        ok: false,
        dryRun,
        command: '',
        message: err.message,
      };
      failed++;
      results.push(entry);
      if (onProgress) onProgress(entry, i + 1, repos.length);
      continue;
    }

    if (dryRun) {
      const entry = {
        repo: repoName,
        ok: true,
        dryRun: true,
        command: spec.displayCommand,
        message: `[SIMULAÇÃO] Executaria: ${spec.displayCommand}`,
      };
      succeeded++;
      results.push(entry);
      if (onProgress) onProgress(entry, i + 1, repos.length);
      continue;
    }

    if (demo) {
      const demoRes = applyDemoMutation(actionId, repoName);
      const entry = {
        repo: repoName,
        ok: demoRes.ok,
        dryRun: false,
        command: spec.displayCommand,
        message: demoRes.message,
      };
      if (entry.ok) succeeded++;
      else failed++;
      results.push(entry);
      if (onProgress) onProgress(entry, i + 1, repos.length);
      continue;
    }

    const res = await runGh(spec.args);
    const entry = {
      repo: repoName,
      ok: res.ok,
      dryRun: false,
      command: spec.displayCommand,
      message: res.ok
        ? (res.stdout || res.stderr || 'Concluído com sucesso.').trim()
        : (res.stderr || res.stdout || 'Erro ao executar comando.').trim(),
    };

    if (entry.ok) succeeded++;
    else failed++;
    results.push(entry);
    if (onProgress) onProgress(entry, i + 1, repos.length);
  }

  return {
    actionId,
    dryRun,
    demo,
    results,
    succeeded,
    failed,
  };
}
