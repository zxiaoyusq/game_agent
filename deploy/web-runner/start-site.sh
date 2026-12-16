#!/bin/sh
# 只操作本项目已创建的容器。数据库先就绪，绝不并行运行两个工作流实例。
set -eu
root=${1:?缺少部署根目录}
base=$(dirname "$0")
test -s "$root/model-credentials/llm-api-key"
test -S "$base/socket/runner.sock"
# 恢复开机后可能丢失的本项目防火墙表，保留其他表和现存的运行规则。
if ! nft list table inet game_agent_incident_20261215 >/dev/null 2>&1; then
    nft -f "$base/ingress-guard.nft"
fi
start_container() {
    if [ "$(docker inspect --format '{{.State.Running}}' "$1")" != true ]; then
        docker start "$1" >/dev/null
    fi
}
wait_ready() {
    attempts=0
    until "$@" >/dev/null 2>&1; do
        attempts=$((attempts+1))
        if [ "$attempts" -ge 45 ]; then
            echo '工作台组件就绪检查超时' >&2
            return 1
        fi
        sleep 1
    done
}
start_container game-agent-storage-postgres-1
wait_ready docker exec game-agent-storage-postgres-1 pg_isready -q
start_container game-agent-workflow-tls
start_container game-agent-h5-reports-1
start_container game-agent-recovery-api
start_container game-agent-recovery-web
wait_ready curl -q --noproxy '*' -fsS --max-time 2 -H 'Host: pagent.ahagamecenter.com' http://127.0.0.1:24681/api/health
# 从实际运行的后端验证密钥只读挂载和配置，避免只检查主机上的文件。
docker exec game-agent-recovery-api python -c '
from pathlib import Path
from dotenv import dotenv_values
cfg=dotenv_values("/service/backend/.env",interpolate=False)
key=Path(cfg["LLM_API_KEY_FILE"])
if not key.is_file() or not key.read_bytes().strip() or not Path(cfg["GAME_MCP_CONFIG"]).is_file() or not Path(cfg["GAME_WEB_RUNNER_SOCKET"]).is_socket():
    raise SystemExit("服务凭据或构建入口挂载不完整")
'
echo '工作台启动检查通过'
