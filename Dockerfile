FROM node:22-alpine

# Instala o GitHub CLI (gh) e certificados CA
RUN apk add --no-cache github-cli ca-certificates

WORKDIR /app

# Copia apenas os arquivos necessários da aplicação
COPY package.json ./
COPY bin ./bin
COPY src ./src
COPY public ./public

# Prepara o diretório de configuração do gh para o usuário não-root
RUN mkdir -p /home/node/.config/gh \
  && chown -R node:node /app /home/node/.config

USER node

ENV HOST=0.0.0.0
ENV PORT=3847
ENV NO_OPEN=1

EXPOSE 3847

ENTRYPOINT ["node", "bin/gh-cleaner.js"]
CMD ["web"]
