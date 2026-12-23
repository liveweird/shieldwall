FROM node:24-bookworm-slim@sha256:115c0283a4266dd3efe6c0cd3841738842d8fd66fb8b4fd2eebbaee2ff7d27b8 AS dev

RUN npm install --global pnpm@12.30.1

WORKDIR /workspace
ENV CI=true
RUN chown node:node /workspace
USER node

COPY --chown=node:node package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm install --frozen-lockfile

COPY --chown=node:node . .

EXPOSE 5173
CMD ["pnpm", "dev"]

FROM dev AS build

RUN pnpm build

FROM nginx/nginx-unprivileged:1.31.9-alpine@sha256:60214a103e6f38e953ff957f34b1f2e97a9db801ab2df3821da955d0fe6cadd6 AS production

COPY --from=build --chown=101:101 /workspace/dist /usr/share/nginx/html

EXPOSE 8080

FROM mcr.microsoft.com/playwright:v1.66.0-noble@sha256:34fd38488e4367bb217f88795119f8f07eb2822ee8684d7f24d3430945319bbe AS browser

RUN npm install --global pnpm@12.30.1

WORKDIR /workspace
ENV CI=true
RUN chown pwuser:pwuser /workspace
USER pwuser

COPY --chown=pwuser:pwuser package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm install --frozen-lockfile

COPY --chown=pwuser:pwuser . .

CMD ["pnpm", "test:browser"]
