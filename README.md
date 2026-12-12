<p align="left">
  <img src="public/logo.svg" alt="GH Cleaner logo" width="48" height="48" />
</p>

# GH Cleaner

Ferramenta visual (**Interface Web local**) em Node.js puro (zero dependências externas) para listar, filtrar e gerenciar/apagar múltiplos repositórios do GitHub de uma única vez usando o **GitHub CLI (`gh`)**.

## ✨ Recursos

- **Interface Web local**: dashboard no navegador com tabela, busca instantânea, filtros combinados, checkboxes (com `Shift+clique` para intervalo), progresso em tempo real e modal de confirmação.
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

### Iniciar a Interface Web
```powershell
# Abre em http://127.0.0.1:3847
npm start
```

### Testar com dados fictícios (Modo Demo)
Quer testar toda a interface antes de conectar sua conta real?
```powershell
npm run demo
```

### Opções extras
```powershell
node bin/gh-cleaner.js --port 4000 --no-open
node bin/gh-cleaner.js --help
```

## 🐳 Rodando com Docker

A imagem já inclui **Node.js 22 + GitHub CLI (`gh`)** — você não precisa instalar o `gh` na sua máquina.

### Atalhos via `npm run`

```powershell
# Subir a aplicação (http://localhost:3847)
npm run docker:up

# Encerrar containers
npm run docker:down
```

> **Login sem dor de cabeça:**
> - Basta clicar em **🔑 Conectar GitHub** no topo da interface: o sistema gera o código único (Device Flow) com botão de copiar + link direto para `github.com/login/device`, ou permite colar um Personal Access Token (PAT).
> - O login feito no Docker fica salvo no volume persistente `gh-config`.

## 🧪 Testes

```powershell
npm test
```
