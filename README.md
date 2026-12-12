<h1>
  <img src="public/logo.svg" alt="GH Cleaner logo" width="34" height="34" align="absmiddle" />
  GH Cleaner
</h1>

Ferramenta web local em Node.js puro (zero dependências externas) para listar, filtrar e gerenciar múltiplos repositórios do GitHub de uma vez usando o **GitHub CLI (`gh`)**.

## Recursos

- **Interface Web local**: visualização em **Lista** ou **Grade** (com preferência salva), tema **claro/escuro**, busca instantânea (`/`), seleção em intervalo (`Shift+clique`), progresso em tempo real e modal de confirmação.
- **Sugestões de limpeza**: destaca repositórios que parecem de teste, quase vazios, abandonados no início ou forks inativos, exibindo o motivo de cada sugestão e permitindo ignorar ou restaurar itens individualmente.
- **Ações em massa via `gh` CLI**:
  - Apagar repositórios (`gh repo delete --yes`)
  - Arquivar / Desarquivar (`gh repo archive` / `unarchive`)
  - Tornar privado / Tornar público (`gh repo edit --visibility ...`)
- **Segurança contra acidentes**:
  - **Modo Simulação** ativado por padrão para testar antes de executar de verdade.
  - **Proteção para repositórios com estrelas** ativada por padrão (bloqueia seleção até você desativar conscientemente).
  - **Confirmação explícita** exigindo digitar `APAGAR` antes de qualquer exclusão real.
- **Filtros e ordenação**:
  - Busca por nome, descrição ou linguagem.
  - Painel expansível de filtros: tipo (forks, originais, arquivados, ativos), visibilidade (públicos, privados) e inatividade (> 3m, 6m, 1 ano, 2 anos).
  - Ordenação por último push, tamanho, estrelas ou nome.

## Pré-requisitos

1. **Node.js 18+**
2. **GitHub CLI (`gh`)** instalado e autenticado:
   ```bash
   # Fazer login
   gh auth login

   # Garantir permissão para apagar repositórios
   gh auth refresh -h github.com -s delete_repo
   ```

## Como usar

### Iniciar a Interface Web
```bash
# Abre em http://127.0.0.1:3847
npm start
```

### Testar com dados fictícios (Modo Demo)
```bash
npm run demo
```

### Opções extras
```bash
node bin/gh-cleaner.js --port 4000 --no-open
node bin/gh-cleaner.js --help
```

## Rodando com Docker

A imagem já inclui **Node.js 22 + GitHub CLI (`gh`)** — não é necessário instalar o `gh` na sua máquina.

```bash
# Subir a aplicação (http://localhost:3847)
npm run docker:up

# Encerrar containers
npm run docker:down
```

> **Login pelo navegador:**
> - Clique em **Conectar GitHub** no topo da interface para gerar o código único (Device Flow) com link direto para `github.com/login/device`, ou conecte usando um Personal Access Token (PAT).
> - No Docker, a autenticação fica salva no volume persistente `gh-config`.

## Testes

```bash
npm test
```
