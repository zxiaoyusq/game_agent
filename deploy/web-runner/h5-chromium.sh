#!/bin/sh
# 浏览器只有只读运行环境和临时目录。网络请求由外层脚本逐次检查并代取。
set -eu
exec /usr/bin/bwrap --unshare-all --new-session --die-with-parent --cap-drop ALL --clearenv \
    --ro-bind /srv/runtime / --proc /proc --dev /dev --tmpfs /tmp --tmpfs /dev/shm \
    --chdir /tmp --setenv HOME /tmp --setenv LANG C.UTF-8 --setenv PATH /usr/bin:/bin \
    /bin/sh -ec 'exec /opt/browsers/chromium_headless_shell-*/chrome-headless-shell-linux64/chrome-headless-shell "$@"' chromium "$@"
