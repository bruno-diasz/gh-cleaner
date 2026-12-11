import readline from 'node:readline';
import {
  checkGhStatus,
  executeBulkAction,
  listRepos,
  logoutGh,
} from '../gh.js';
import {
  filterAndSortRepos,
  filterEligibleRepos,
  formatRelativeDate,
  formatSizeKb,
  getActionEligibility,
  isRepoProtected,
} from '../filters.js';

const ANSI = {
  reset: '\x1b[0m',
  bold: '\x1b[1m',
  dim: '\x1b[2m',
  inverse: '\x1b[7m',
  red: '\x1b[31m',
  green: '\x1b[32m',
  yellow: '\x1b[33m',
  blue: '\x1b[34m',
  cyan: '\x1b[36m',
  gray: '\x1b[90m',
  clearScreen: '\x1b[2J\x1b[H',
  hideCursor: '\x1b[?25l',
  showCursor: '\x1b[?25h',
};

const FILTER_PRESETS = [
  { label: 'Todos', visibility: 'all', type: 'all', inactivity: 'all' },
  { label: 'Forks', visibility: 'all', type: 'forks', inactivity: 'all' },
  { label: 'Privados', visibility: 'private', type: 'all', inactivity: 'all' },
  { label: 'Públicos', visibility: 'public', type: 'all', inactivity: 'all' },
  { label: 'Arquivados', visibility: 'all', type: 'archived', inactivity: 'all' },
  { label: 'Inativos > 6m', visibility: 'all', type: 'all', inactivity: '6m' },
  { label: 'Inativos > 1a', visibility: 'all', type: 'all', inactivity: '1y' },
  { label: 'Inativos > 2a', visibility: 'all', type: 'all', inactivity: '2y' },
];

const SORT_PRESETS = [
  { label: 'Último push ↓', sortBy: 'pushed', sortDir: 'desc' },
  { label: 'Último push ↑', sortBy: 'pushed', sortDir: 'asc' },
  { label: 'Tamanho ↓', sortBy: 'size', sortDir: 'desc' },
  { label: 'Estrelas ↓', sortBy: 'stars', sortDir: 'desc' },
  { label: 'Nome A-Z', sortBy: 'name', sortDir: 'asc' },
];

const ACTION_CHOICES = [
  { key: '1', id: 'delete', label: 'Apagar repositórios (permanente)', color: ANSI.red },
  { key: '2', id: 'archive', label: 'Arquivar repositórios', color: ANSI.cyan },
  { key: '3', id: 'unarchive', label: 'Desarquivar repositórios', color: ANSI.cyan },
  { key: '4', id: 'make-private', label: 'Tornar privados', color: ANSI.yellow },
  { key: '5', id: 'make-public', label: 'Tornar públicos', color: ANSI.yellow },
];

function padRight(str, len) {
  const s = String(str ?? '');
  if (s.length >= len) return s.slice(0, Math.max(0, len - 1)) + (len > 1 ? '…' : '');
  return s + ' '.repeat(len - s.length);
}

function padLeft(str, len) {
  const s = String(str ?? '');
  if (s.length >= len) return s.slice(0, len);
  return ' '.repeat(len - s.length) + s;
}

async function promptLine(question) {
  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
  });
  return new Promise((resolve) => {
    rl.question(question, (answer) => {
      rl.close();
      resolve(answer);
    });
  });
}

export async function startCliTui({ demo = false } = {}) {
  if (!process.stdin.isTTY) {
    console.error('O modo CLI interativo requer um terminal TTY.');
    process.exitCode = 1;
    return;
  }

  console.log(`${ANSI.cyan}Verificando GitHub CLI (gh)...${ANSI.reset}`);
  const status = await checkGhStatus({ demo });

  if (!status.installed || !status.authenticated) {
    console.log('');
    console.log(`${ANSI.red}${ANSI.bold}Não foi possível iniciar com o gh CLI:${ANSI.reset}`);
    console.log(`  ${status.message}`);
    console.log('');
    console.log(`${ANSI.dim}Dica: você pode testar a interface com dados fictícios rodando: npm run demo:cli${ANSI.reset}`);
    process.exitCode = 1;
    return;
  }

  console.log(`${ANSI.cyan}Carregando repositórios de @${status.username}...${ANSI.reset}`);
  let allRepos = [];
  try {
    allRepos = await listRepos({ demo });
  } catch (err) {
    console.error(`${ANSI.red}Erro ao listar repositórios:${ANSI.reset} ${err.message}`);
    process.exitCode = 1;
    return;
  }

  const state = {
    repos: allRepos,
    filtered: [],
    selected: new Set(),
    cursor: 0,
    scrollOffset: 0,
    filterIndex: 0,
    sortIndex: 0,
    search: '',
    dryRun: true,
    protectStarred: true,
    mode: 'list', // 'list' | 'search' | 'actions' | 'results'
    notice: status.hasDeleteScope
      ? ''
      : 'Aviso: escopo delete_repo ausente. Rode `gh auth refresh -h github.com -s delete_repo` para apagar.',
    lastResults: null,
  };

  function recompute() {
    const preset = FILTER_PRESETS[state.filterIndex];
    const sort = SORT_PRESETS[state.sortIndex];
    state.filtered = filterAndSortRepos(state.repos, {
      search: state.search,
      visibility: preset.visibility,
      type: preset.type,
      inactivity: preset.inactivity,
      sortBy: sort.sortBy,
      sortDir: sort.sortDir,
    });
    if (state.cursor >= state.filtered.length) {
      state.cursor = Math.max(0, state.filtered.length - 1);
    }
    if (state.scrollOffset > state.cursor) {
      state.scrollOffset = state.cursor;
    }
  }

  function render() {
    const cols = Math.max(80, process.stdout.columns || 100);
    const rows = Math.max(18, process.stdout.rows || 28);
    const listHeight = Math.max(5, rows - 10);

    if (state.cursor < state.scrollOffset) {
      state.scrollOffset = state.cursor;
    } else if (state.cursor >= state.scrollOffset + listHeight) {
      state.scrollOffset = state.cursor - listHeight + 1;
    }

    const out = [];
    out.push(ANSI.clearScreen);

    // Header
    const modeTag = status.demo
      ? `${ANSI.cyan}[DEMO]${ANSI.reset}`
      : `${ANSI.green}[@${status.username}]${ANSI.reset}`;
    const dryTag = state.dryRun
      ? `${ANSI.cyan}${ANSI.bold}SIMULAÇÃO: ON${ANSI.reset}`
      : `${ANSI.red}${ANSI.bold}MODO REAL${ANSI.reset}`;
    const protTag = state.protectStarred
      ? `${ANSI.green}PROTEGER ⭐: ON${ANSI.reset}`
      : `${ANSI.yellow}PROTEGER ⭐: OFF${ANSI.reset}`;

    out.push(`${ANSI.bold}GH Cleaner (CLI)${ANSI.reset}  ${modeTag}  |  ${dryTag}  |  ${protTag}`);
    out.push(ANSI.gray + '─'.repeat(Math.min(cols, 120)) + ANSI.reset);

    if (state.mode === 'actions') {
      const selectedObjects = state.repos.filter((r) => state.selected.has(r.nameWithOwner));
      const eligibility = getActionEligibility(selectedObjects);
      const availableChoices = ACTION_CHOICES.filter((ch) => eligibility[ch.id] > 0);

      out.push('');
      out.push(
        `${ANSI.bold}Escolha a ação para ${selectedObjects.length} repositório(s) selecionado(s):${ANSI.reset} ` +
          (state.dryRun ? `${ANSI.cyan}(Modo Simulação)${ANSI.reset}` : `${ANSI.red}(MODO REAL)${ANSI.reset}`)
      );
      out.push('');
      for (const ch of availableChoices) {
        const countForAction = eligibility[ch.id];
        const suffix =
          ch.id !== 'delete' && countForAction < selectedObjects.length
            ? ` ${ANSI.dim}(${countForAction} elegível${countForAction === 1 ? '' : 'is'})${ANSI.reset}`
            : '';
        out.push(`  ${ANSI.bold}[${ch.key}]${ANSI.reset} ${ch.color}${ch.label}${ANSI.reset}${suffix}`);
      }
      out.push(`  ${ANSI.bold}[0 / Esc]${ANSI.reset} Cancelar`);
      out.push('');
      out.push(`${ANSI.dim}Repositórios selecionados:${ANSI.reset}`);
      const preview = Array.from(state.selected).slice(0, 10);
      for (const r of preview) {
        out.push(`  • ${r}`);
      }
      if (state.selected.size > 10) {
        out.push(`  ${ANSI.dim}... e mais ${state.selected.size - 10} repositório(s)${ANSI.reset}`);
      }
      process.stdout.write(out.join('\n') + '\n');
      return;
    }

    if (state.mode === 'results' && state.lastResults) {
      const rep = state.lastResults;
      out.push('');
      out.push(
        `${ANSI.bold}Resultado (${rep.dryRun ? 'SIMULAÇÃO' : 'EXECUTADO'}):${ANSI.reset} ` +
          `${ANSI.green}${rep.succeeded} sucesso(s)${ANSI.reset}, ${ANSI.red}${rep.failed} falha(s)${ANSI.reset}`
      );
      out.push('');
      for (const item of rep.results.slice(0, rows - 8)) {
        const mark = item.ok ? `${ANSI.green}✔${ANSI.reset}` : `${ANSI.red}✖${ANSI.reset}`;
        out.push(`  ${mark} ${ANSI.bold}${item.repo}${ANSI.reset} — ${item.message}`);
      }
      out.push('');
      out.push(`${ANSI.dim}Pressione qualquer tecla para voltar à lista...${ANSI.reset}`);
      process.stdout.write(out.join('\n') + '\n');
      return;
    }

    // Filter & Search bar
    const preset = FILTER_PRESETS[state.filterIndex];
    const sort = SORT_PRESETS[state.sortIndex];
    const searchDisplay =
      state.mode === 'search'
        ? `${ANSI.yellow}/${state.search}_${ANSI.reset}`
        : state.search
          ? `${ANSI.cyan}"${state.search}"${ANSI.reset}`
          : `${ANSI.dim}(nenhuma)${ANSI.reset}`;

    out.push(
      `Filtro: ${ANSI.bold}${preset.label}${ANSI.reset}  |  ` +
        `Ordem: ${ANSI.bold}${sort.label}${ANSI.reset}  |  ` +
        `Busca: ${searchDisplay}  |  ` +
        `Selecionados: ${ANSI.bold}${ANSI.cyan}${state.selected.size}${ANSI.reset}/${state.filtered.length} (total ${state.repos.length})`
    );

    if (state.notice) {
      out.push(`${ANSI.yellow}⚠ ${state.notice}${ANSI.reset}`);
    } else {
      out.push('');
    }

    // Column header
    const nameCol = Math.max(24, Math.min(46, cols - 48));
    out.push(
      `${ANSI.dim}    ${padRight('Repositório', nameCol)} ${padRight('Tags', 14)} ${padLeft('⭐', 5)} ${padLeft('Tam.', 9)} ${padLeft('Push', 8)}${ANSI.reset}`
    );

    if (state.filtered.length === 0) {
      out.push('');
      out.push(`  ${ANSI.dim}Nenhum repositório encontrado para este filtro.${ANSI.reset}`);
    } else {
      const slice = state.filtered.slice(state.scrollOffset, state.scrollOffset + listHeight);
      for (let i = 0; i < slice.length; i++) {
        const repo = slice[i];
        const globalIdx = state.scrollOffset + i;
        const isCurrent = globalIdx === state.cursor;
        const prot = isRepoProtected(repo, { protectStarred: state.protectStarred });
        const isSel = state.selected.has(repo.nameWithOwner);

        const check = prot ? '🔒' : isSel ? '[x]' : '[ ]';
        const tags = [
          repo.isPrivate ? 'PRIV' : 'PUB',
          repo.isFork ? 'FORK' : '',
          repo.isArchived ? 'ARCH' : '',
        ]
          .filter(Boolean)
          .join(',');

        const line =
          `${isCurrent ? '▶' : ' '} ${padRight(check, 3)} ` +
          `${padRight(repo.nameWithOwner, nameCol)} ` +
          `${padRight(tags, 14)} ` +
          `${padLeft(repo.stargazerCount || 0, 5)} ` +
          `${padLeft(formatSizeKb(repo.diskUsage), 9)} ` +
          `${padLeft(formatRelativeDate(repo.pushedAt), 8)}`;

        if (isCurrent) {
          out.push(`${ANSI.inverse}${line}${ANSI.reset}`);
        } else if (isSel) {
          out.push(`${ANSI.cyan}${line}${ANSI.reset}`);
        } else if (prot) {
          out.push(`${ANSI.dim}${line}${ANSI.reset}`);
        } else {
          out.push(line);
        }
      }
    }

    // Footer
    out.push(ANSI.gray + '─'.repeat(Math.min(cols, 120)) + ANSI.reset);
    if (state.mode === 'search') {
      out.push(`${ANSI.yellow}Digite para filtrar · Enter confirmar · Esc limpar busca${ANSI.reset}`);
    } else {
      out.push(
        `${ANSI.dim}↑/↓ mover · Espaço marcar · a todos · c limpar · / buscar · f filtro · s ordem · d simulação · p ⭐ · Enter ações · r recarregar · l logout · q sair${ANSI.reset}`
      );
    }

    process.stdout.write(out.join('\n') + '\n');
  }

  recompute();

  return new Promise((resolve) => {
    readline.emitKeypressEvents(process.stdin);
    process.stdin.setRawMode(true);
    process.stdin.resume();
    process.stdout.write(ANSI.hideCursor);

    let busy = false;

    function onResize() {
      if (!busy) render();
    }

    function cleanup() {
      process.stdin.off('keypress', onKeypress);
      process.stdout.off('resize', onResize);
      if (process.stdin.isTTY) {
        process.stdin.setRawMode(false);
      }
      process.stdout.write(ANSI.showCursor + ANSI.clearScreen);
      resolve();
    }

    async function runSelectedAction(actionId) {
      const selectedObjects = state.repos.filter((r) => state.selected.has(r.nameWithOwner));
      const targets = filterEligibleRepos(actionId, selectedObjects).map((r) => r.nameWithOwner);
      if (targets.length === 0) {
        state.notice = 'Nenhum repositório selecionado é elegível para essa ação.';
        state.mode = 'list';
        render();
        return;
      }

      busy = true;

      if (actionId === 'delete' && !state.dryRun) {
        process.stdin.off('keypress', onKeypress);
        process.stdin.setRawMode(false);
        process.stdout.write(ANSI.showCursor + ANSI.clearScreen);

        console.log(`${ANSI.red}${ANSI.bold}⚠️  CONFIRMAÇÃO DE EXCLUSÃO PERMANENTE${ANSI.reset}`);
        console.log(`Você está prestes a APAGAR ${targets.length} repositório(s):`);
        for (const t of targets) console.log(`  - ${t}`);
        console.log('');

        const answer = await promptLine('Digite APAGAR para confirmar (ou Enter para cancelar): ');
        const normalized = answer.trim().toUpperCase();

        process.stdin.setRawMode(true);
        process.stdin.resume();
        process.stdin.on('keypress', onKeypress);
        process.stdout.write(ANSI.hideCursor);

        if (normalized !== 'APAGAR' && normalized !== 'DELETE') {
          state.notice = 'Exclusão cancelada pelo usuário.';
          state.mode = 'list';
          busy = false;
          render();
          return;
        }
      }

      process.stdout.write(
        `${ANSI.clearScreen}${ANSI.cyan}Executando ação (${actionId}) em ${targets.length} repositório(s)...${ANSI.reset}\n`
      );

      const report = await executeBulkAction({
        actionId,
        repos: targets,
        dryRun: state.dryRun,
        demo,
        onProgress: (entry, idx, total) => {
          const mark = entry.ok ? `${ANSI.green}✔${ANSI.reset}` : `${ANSI.red}✖${ANSI.reset}`;
          process.stdout.write(`  [${idx}/${total}] ${mark} ${entry.repo}\n`);
        },
      });

      state.lastResults = report;
      state.mode = 'results';

      if (!state.dryRun && report.succeeded > 0) {
        state.selected.clear();
        try {
          state.repos = await listRepos({ demo });
          recompute();
        } catch (err) {
          state.notice = `Erro ao recarregar lista: ${err.message}`;
        }
      }

      busy = false;
      render();
    }

    async function onKeypress(str, key = {}) {
      if (busy) return;

      if (key.ctrl && key.name === 'c') {
        return cleanup();
      }

      if (state.mode === 'results') {
        state.mode = 'list';
        state.lastResults = null;
        render();
        return;
      }

      if (state.mode === 'search') {
        if (key.name === 'escape') {
          state.search = '';
          state.mode = 'list';
          recompute();
          render();
          return;
        }
        if (key.name === 'return' || key.name === 'enter') {
          state.mode = 'list';
          render();
          return;
        }
        if (key.name === 'backspace') {
          state.search = state.search.slice(0, -1);
          recompute();
          render();
          return;
        }
        if (str && !key.ctrl && !key.meta && str.length === 1 && str >= ' ') {
          state.search += str;
          recompute();
          render();
        }
        return;
      }

      if (state.mode === 'actions') {
        if (key.name === 'escape' || str === '0' || str === 'q') {
          state.mode = 'list';
          render();
          return;
        }
        const selectedObjects = state.repos.filter((r) => state.selected.has(r.nameWithOwner));
        const eligibility = getActionEligibility(selectedObjects);
        const choice = ACTION_CHOICES.find((c) => c.key === str && eligibility[c.id] > 0);
        if (choice) {
          await runSelectedAction(choice.id);
        }
        return;
      }

      // List mode
      state.notice = '';

      if (str === 'q') {
        return cleanup();
      }
      if (key.name === 'up' || str === 'k') {
        state.cursor = Math.max(0, state.cursor - 1);
      } else if (key.name === 'down' || str === 'j') {
        state.cursor = Math.min(Math.max(0, state.filtered.length - 1), state.cursor + 1);
      } else if (key.name === 'space') {
        const current = state.filtered[state.cursor];
        if (current) {
          if (isRepoProtected(current, { protectStarred: state.protectStarred })) {
            state.notice = `${current.nameWithOwner} está protegido por ter estrelas ⭐ (pressione 'p' para desbloquear).`;
          } else if (state.selected.has(current.nameWithOwner)) {
            state.selected.delete(current.nameWithOwner);
          } else {
            state.selected.add(current.nameWithOwner);
          }
        }
      } else if (str === 'a') {
        const selectable = state.filtered.filter(
          (r) => !isRepoProtected(r, { protectStarred: state.protectStarred })
        );
        const allSelected =
          selectable.length > 0 && selectable.every((r) => state.selected.has(r.nameWithOwner));
        for (const r of selectable) {
          if (allSelected) state.selected.delete(r.nameWithOwner);
          else state.selected.add(r.nameWithOwner);
        }
      } else if (str === 'c') {
        state.selected.clear();
        state.notice = 'Seleção limpa.';
      } else if (str === '/') {
        state.mode = 'search';
      } else if (str === 'f') {
        state.filterIndex = (state.filterIndex + 1) % FILTER_PRESETS.length;
        recompute();
      } else if (str === 's') {
        state.sortIndex = (state.sortIndex + 1) % SORT_PRESETS.length;
        recompute();
      } else if (str === 'd') {
        state.dryRun = !state.dryRun;
        state.notice = state.dryRun
          ? 'Modo simulação ativado (nenhuma alteração real).'
          : 'ATENÇÃO: Modo REAL ativado (comandos alterarão sua conta no GitHub).';
      } else if (str === 'p') {
        state.protectStarred = !state.protectStarred;
        if (state.protectStarred) {
          for (const r of state.repos) {
            if ((r.stargazerCount || 0) > 0) state.selected.delete(r.nameWithOwner);
          }
        }
      } else if (str === 'r') {
        busy = true;
        try {
          state.repos = await listRepos({ demo });
          recompute();
          state.notice = 'Lista de repositórios atualizada.';
        } catch (err) {
          state.notice = `Erro ao atualizar: ${err.message}`;
        } finally {
          busy = false;
        }
      } else if (str === 'l') {
        if (demo) {
          state.notice = 'Logout não está disponível no modo demo.';
        } else {
          busy = true;
          process.stdin.off('keypress', onKeypress);
          process.stdin.setRawMode(false);
          process.stdout.write(ANSI.showCursor + ANSI.clearScreen);

          const answer = await promptLine(
            `Deseja desconectar @${status.username || 'sua conta'} do gh CLI? (s/N): `
          );
          const yes = ['s', 'sim', 'y', 'yes'].includes(answer.trim().toLowerCase());

          if (yes) {
            const res = await logoutGh({ demo: false });
            console.log(res.ok ? `${ANSI.green}${res.message}${ANSI.reset}` : `${ANSI.red}${res.message}${ANSI.reset}`);
            if (res.ok) {
              process.stdout.off('resize', onResize);
              resolve();
              return;
            }
          }

          process.stdin.setRawMode(true);
          process.stdin.resume();
          process.stdin.on('keypress', onKeypress);
          process.stdout.write(ANSI.hideCursor);
          state.notice = yes ? 'Não foi possível desconectar.' : 'Logout cancelado.';
          busy = false;
        }
      } else if (key.name === 'return' || key.name === 'enter') {
        if (state.selected.size === 0) {
          state.notice = 'Selecione pelo menos 1 repositório com a barra de espaço antes de escolher uma ação.';
        } else {
          state.mode = 'actions';
        }
      }

      render();
    }

    process.stdin.on('keypress', onKeypress);
    process.stdout.on('resize', onResize);
    render();
  });
}
