<p align="left">
  <img src="public/logo.svg" alt="GH Cleaner logo" width="48" height="48" />
</p>

# GH Cleaner

Ferramenta visual (**Interface Web + Terminal Interativo CLI**) em Node.js puro (zero dependências externas) para listar, filtrar e gerenciar/apagar múltiplos repositórios do GitHub de uma única vez usando o **GitHub CLI (`gh`)**.

## ✨ Recursos

- **Dois modos de uso**:
  - **Interface Web local**: dashboard dark-mode no navegador com tabela, busca instantânea, filtros rápidos, checkboxes e modal de confirmação.
  - **Terminal Interativo (CLI/TUI)**: navegação por setas, marcação com barra de espaço, filtros e busca direto no terminal.
- **Ações em massa via `gh` CLI**:
  - 🗑️ Apagar repositórios (`gh repo delete --yes`)
  - 📦 Arquivar / 📂 Desarquivar (`gh repo archive` / `unarchive`)
  - 🔒 Tornar privado / 🌐 Tornar público (`gh repo edit --visibility ...`)
- **Segurança contra acidentes**:
  - **Modo Simulação** ativado por padrão para testar antes de executar de verdade.
  - **Proteção para repositórios com estrelas ⭐** ativada por padrão (bloqueia seleção até você desativar conscientemente).
  - **Confirmação explícita** exigindo digitar `APAGAR` antes de qualquer exclusão real.
- **Filtros e ordenação**:
  - Busca por nome, descrição ou linguagem.
  - Filtros rápidos: forks, originais, públicos, privados, arquivados, inativos (> 3m, 6m, 1 ano, 2 anos).
  - Ordenação por último push, tamanho, estrelas ou nome.

## 📋 Pré-requisitos

1. **Node.js 18+**
2. **GitHub CLI (`gh`)** instalado e autenticado:
   ```powershell
   # Instalar no Windows via winget (caso ainda não tenha)
   winget install --id GitHub.cli

   # Fazer login
   gh auth login

   # Garantir permissão para apagar repositórios
   gh auth refresh -h github.com -s delete_repo
   ```

## 🚀 Como usar

### Menu interativo (escolher Web ou CLI ao iniciar)
```powershell
npm start
```

### Iniciar diretamente em um dos modos
```powershell
# Interface Web (abre em http://127.0.0.1:3847)
npm run web

# Terminal Interativo (CLI/TUI)
npm run cli
```

### Testar com dados fictícios (Modo Demo)
Quer testar toda a interface antes de conectar sua conta real?
```powershell
npm run demo:web
npm run demo:cli
```

### Opções extras
```powershell
node bin/gh-cleaner.js web --port 4000 --no-open
node bin/gh-cleaner.js --help
```

## 🐳 Rodando com Docker

A imagem já inclui **Node.js 22 + GitHub CLI (`gh`)** — você não precisa instalar o `gh` na sua máquina.

### Atalhos prontos via `npm run`

```powershell
# 1. Subir a Interface Web (http://localhost:3847)
npm run docker:web

# 2. Fazer login direto pela Interface Web (botão "🔑 Conectar GitHub")
#    OU pelo terminal em 1 comando (já pede delete_repo automaticamente):
npm run docker:login

# 3. Usar o Terminal Interativo (CLI/TUI)
npm run docker:cli

# 4. Testar em modo Demo (sem login)
npm run docker:demo:web
npm run docker:demo:cli

# 5. Desconectar conta ou encerrar containers
npm run docker:logout
npm run docker:down
```

> **Login sem dor de cabeça:**
> - Na **Interface Web**, basta clicar em **🔑 Conectar GitHub** no topo: o sistema gera o código único (Device Flow) com botão de copiar + link direto para `github.com/login/device`, ou permite colar um Personal Access Token (PAT).
> - No **Terminal**, `npm run docker:login` (Docker) ou `npm run gh:login` (local) já pula todas as perguntas do `gh` e solicita diretamente o escopo `delete_repo`.
> - O login feito no Docker fica salvo no volume persistente `gh-config` e vale tanto para o modo Web quanto para o modo CLI.

## ⌨️ Atalhos no modo CLI

| Tecla | Ação |
| --- | --- |
| `↑` / `↓` ou `j` / `k` | Navegar na lista |
| `Espaço` | Selecionar / desmarcar repositório |
| `a` | Selecionar / desmarcar todos os visíveis |
| `c` | Limpar toda a seleção |
| `/` | Buscar por nome, descrição ou linguagem |
| `f` | Alternar filtro rápido (Todos, Forks, Privados, Públicos, Arquivados, Inativos) |
| `s` | Alternar ordenação |
| `d` | Alternar modo simulação (ON/OFF) |
| `p` | Alternar proteção de repositórios com estrelas ⭐ |
| `Enter` | Abrir menu de ações em massa |
| `r` | Recarregar repositórios |
| `l` | Desconectar conta (`gh auth logout`) |
| `q` ou `Ctrl+C` | Sair |

## 🧪 Testes

```powershell
npm test
```
