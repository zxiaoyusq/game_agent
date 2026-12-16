#!/usr/bin/env bash
# 仅由部署人员显式执行。复用仓库固定的构建脚本，在临时目录建立运行库缓存，不修改游戏工程。
set -euo pipefail
root="$(cd "$(dirname "$0")/../../.." && pwd)"
scripts="$root/games/ball-sort-fusion/scripts"
cache="${H5_COCOS_WEB_DIR:-${XDG_CACHE_HOME:-$HOME/.cache}/cocos/web-3.8.8}"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
mkdir -p "$work/scripts" "$work/evidence" "$work/public/assets" "$work/public/engine"
cp "$scripts"/{setup-engine.sh,build-engine.cjs,engine-package-lock.json,prepare-effects.mjs,verify-engine-source.py} "$work/scripts/"
# 脚本位于可编辑的样例工程，必须先固定身份，避免执行后来被改动的项目代码。
(cd "$work/scripts" && sha256sum --check --status <<'LOCK'
37e1a7688cb64b3e14462d7e7e75cf8cfd4b6247ae78b3915745ead0ae221add  setup-engine.sh
ef8dbfac8bdc655ecff4dc8a2661b18cc3c5bd41801611f8fcbeb209fe9a476b  build-engine.cjs
593449329b5b734fd18dd0aa829f75907e0151b80aac84a4620834b1749c4efa  engine-package-lock.json
1c6bd6e7419fbc091ab98c4667435d727c46a03c154ad9ea761ab001614f7f55  prepare-effects.mjs
3db0efbe488c0cf79e5b398f31203da75450d088c924c4e653c0419ad38f4252  verify-engine-source.py
LOCK
) || { echo 'Cocos 构建脚本或依赖锁与固定版本不符' >&2; exit 1; }
# 始终从散列核验通过的归档解压到临时目录，不修改开发者已有引擎和依赖。
export COCOS_ENGINE_ARCHIVE="${COCOS_ENGINE_ARCHIVE:-${XDG_CACHE_HOME:-$HOME/.cache}/cocos/engine-3.8.8.tar.gz}"
COCOS_ENGINE_PATH="$work/cocos-engine-3.8.8" bash "$work/scripts/setup-engine.sh"
# 发布前与生产读取器共用同一份 SHA-256 锁定值。
(cd "$root/backend" && H5_COCOS_WEB_DIR="$work/public" python -c 'from app.services.workflow.h5_base import _cocos_files; _cocos_files()')
mkdir -p "$cache/engine" "$cache/assets"
cp "$work/public/engine"/{cc.js,LICENSE.md} "$cache/engine/"
cp "$work/public/assets/effects.json" "$cache/assets/"
printf '已准备 Cocos Engine Web 3.8.8 缓存 %s\n' "$cache"
