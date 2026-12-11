#!/usr/bin/env node
import readline from 'node:readline';
import { startWebServer } from '../src/web/server.js';
import { startCliTui } from '../src/cli/tui.js';

function parseArgs(argv) {
  const args = argv.slice(2);
  let mode = null;
  let demo = false;
  let openBrowser = process.env.NO_OPEN !== '1' && process.env.NO_OPEN !== 'true';
  let host = process.env.HOST || '127.0.0.1';
  let port = Number(process.env.PORT) || 3847;
  let help = false;

  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === 'web' || a === 'cli') {
      mode = a;
    } else if (a === '--demo') {
      demo = true;
    } else if (a === '--no-open') {
      openBrowser = false;
    } else if (a === '--host' && args[i + 1]) {
      host = args[++i];
    } else if (a === '--port' && args[i + 1]) {
      const parsed = Number(args[++i]);
      if (Number.isInteger(parsed) && parsed > 0 && parsed < 65536) {
        port = parsed;
      }
    } else if (a === '-h' || a === '--help') {
      help = true;
    }
  }

  return { mode, demo, openBrowser, host, port, help };
}

function printHelp() {
  console.log(`
🧹 gh-cleaner — Limpeza visual de repositórios do GitHub usando gh CLI

Uso:
  gh-cleaner [web|cli] [opções]

Comandos:
  (sem argumento)   Abre o menu para escolher entre Interface Web ou CLI
  web               Inicia diretamente a Interface Web local no navegador
  cli               Inicia diretamente a Interface Interativa no terminal (TUI)

Opções:
  --demo            Usa repositórios fictícios para testar sem tocar no GitHub
  --host <addr>     Endereço de bind do servidor web (padrão: 127.0.0.1)
  --port <num>      Porta do servidor web (padrão: 3847)
  --no-open         Não abre o navegador automaticamente no modo web
  -h, --help        Exibe esta ajuda

Atalhos npm:
  npm start         Menu interativo (escolher Web ou CLI)
  npm run web       Inicia direto na Interface Web
  npm run cli       Inicia direto no Terminal Interativo (CLI)
  npm run demo:web  Interface Web com dados fictícios
  npm run demo:cli  Terminal CLI com dados fictícios
`);
}

async function askMode() {
  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
  });

  console.log('');
  console.log('  🧹 gh-cleaner — Escolha como deseja iniciar:');
  console.log('');
  console.log('    [1] Interface Web (abre no navegador com tabela, filtros e checkboxes)');
  console.log('    [2] Terminal Interativo (CLI/TUI com setas e barra de espaço)');
  console.log('    [0] Sair');
  console.log('');

  return new Promise((resolve) => {
    rl.question('  Digite sua escolha [1/2/0]: ', (answer) => {
      rl.close();
      const trimmed = answer.trim().toLowerCase();
      if (trimmed === '1' || trimmed === 'web') return resolve('web');
      if (trimmed === '2' || trimmed === 'cli') return resolve('cli');
      return resolve(null);
    });
  });
}

async function main() {
  const opts = parseArgs(process.argv);

  if (opts.help) {
    printHelp();
    return;
  }

  let mode = opts.mode;
  if (!mode) {
    mode = await askMode();
  }

  if (mode === 'web') {
    await startWebServer({
      host: opts.host,
      port: opts.port,
      demo: opts.demo,
      openBrowser: opts.openBrowser,
    });
  } else if (mode === 'cli') {
    await startCliTui({ demo: opts.demo });
  } else {
    console.log('Encerrado.');
  }
}

main().catch((err) => {
  console.error('Erro inesperado:', err.message);
  process.exitCode = 1;
});
