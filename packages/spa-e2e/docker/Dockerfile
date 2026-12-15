# Headless Chromium for screenshot capture; the devcontainer's own chromium never composites.
# Pinned to node's bookworm base, with Debian's chromium from apt.
FROM node:24-bookworm-slim

RUN apt-get -o Acquire::Retries=3 update && apt-get -o Acquire::Retries=3 install -y --no-install-recommends \
    chromium \
    fonts-liberation \
    fonts-dejavu \
    libatk-bridge2.0-0 \
    libatk1.0-0 \
    libatspi2.0-0 \
    libcups2 \
    libdbus-1-3 \
    libdrm2 \
    libgbm1 \
    libgtk-3-0 \
    libnspr4 \
    libnss3 \
    libxcomposite1 \
    libxdamage1 \
    libxfixes3 \
    libxkbcommon0 \
    libxrandr2 \
    xdg-utils \
    && rm -rf /var/lib/apt/lists/* \
    && apt-get clean

EXPOSE 9222

# `--network host` shares the devcontainer's loopback, so the default DevTools bind is reachable.
CMD ["/usr/bin/chromium", \
     "--headless", \
     "--no-sandbox", \
     "--disable-setuid-sandbox", \
     "--disable-dev-shm-usage", \
     "--disable-gpu", \
     "--remote-debugging-port=9222", \
     "--user-data-dir=/tmp/chrome-profile", \
     "--no-first-run"]
