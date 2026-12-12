#!/usr/bin/env node
import { startWebServer } from '../src/server.js';

function parseArgs(argv) {
  const args = argv.slice(2);
  let demo = false;
  let openBrowser = process.env.NO_OPEN !== '1' && process.env.NO_OPEN !== 'true';
  let host = process.env.HOST || '127.0.0.1';
  let port = Number(process.env.PORT) || 3847;
  let help = false;

  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === '--demo') {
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

  return { demo, openBrowser, host, port, help };
}

function printHelp() {
  console.log(`
🧹 gh-cleaner — Limpeza visual de repositórios do GitHub usando gh CLI

Uso:
  gh-cleaner [opções]

Opções:
  --demo            Usa repositórios fictícios para testar sem tocar no GitHub
  --host <addr>     Endereço de bind do servidor web (padrão: 127.0.0.1)
  --port <num>      Porta do servidor web (padrão: 3847)
  --no-open         Não abre o navegador automaticamente
  -h, --help        Exibe esta ajuda

Atalhos npm:
  npm start         Inicia a Interface Web local no navegador
  npm run demo      Inicia a Interface Web com dados fictícios
`);
}

async function main() {
  const opts = parseArgs(process.argv);

  if (opts.help) {
    printHelp();
    return;
  }

  await startWebServer({
    host: opts.host,
    port: opts.port,
    demo: opts.demo,
    openBrowser: opts.openBrowser,
  });
}

main().catch((err) => {
  console.error('Erro inesperado:', err.message);
  process.exitCode = 1;
});
