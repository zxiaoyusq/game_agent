# 只用此镜像制作离线文件系统，正式构建不连接 Docker 服务或包仓库。
FROM python:3.14-slim@sha256:03d49e06b761277805c529646a538515c22d7b1e2240fc62b704b0e027a2ae2e AS certificates
FROM node:22-bookworm-slim@sha256:bb1bfa8eeb0ecbb463fc52f1b689d147b73f53cc57ab6cf0d22eb27504e27070
COPY --from=certificates /etc/ssl/certs/ca-certificates.crt /etc/ssl/certs/ca-certificates.crt
ENV PLAYWRIGHT_BROWSERS_PATH=/opt/browsers NPM_CONFIG_UPDATE_NOTIFIER=false
RUN sed -i 's|http://deb.debian.org|https://mirrors.aliyun.com|g' /etc/apt/sources.list.d/debian.sources && \
    apt-get -o Acquire::Retries=2 -o Acquire::https::Timeout=18 update && \
    apt-get install -y --no-install-recommends ca-certificates fonts-noto-cjk zip unzip \
        libasound2 libatk-bridge2.0-0 libatk1.0-0 libcairo2 libcups2 libdbus-1-3 \
        libdrm2 libgbm1 libnspr4 libnss3 libpango-1.0-0 libx11-6 libxcb1 libxcomposite1 \
        libxdamage1 libxext6 libxfixes3 libxkbcommon0 libxrandr2 libxshmfence1 && \
    mkdir -p /opt/browsers /opt/npm-cache /opt/seed && \
    chown node:node /opt/browsers /opt/npm-cache /opt/seed
USER node
WORKDIR /opt/seed
# 预热两个安装入口所需的元数据和包内容。正式执行时 npm 强制离线。
RUN echo '{}' > package.json && \
    npm install --fetch-retry-mintimeout=1500 --fetch-retries=4 --fetch-timeout=30000 --cache /opt/npm-cache --ignore-scripts --no-audit --no-fund --save-dev --save-exact playwright@1.63.0 && \
    node -e 'const p = require("./package-lock.json").packages; if(p["node_modules/playwright"].integrity !== "sha512-+7ziBLidS4NaNCdt57SUDT+wYmmd5fmiQejUic/kb+YsYSCPyOOE9sebzMjNmQrsnNpDJqd4WHvV/8lfKfUDUg==" || p["node_modules/playwright-core"].integrity !== "sha512-rYCsBF/M5HjUch52bbtVONEFjv6Xu8sm8h72dNlR5bzIE1fvC/bxgspzkjSfU+MweEMmPM8KJebG6nnyxo5mCg==") process.exit(1)' && \
    node node_modules/playwright/cli.js install chromium --only-shell
