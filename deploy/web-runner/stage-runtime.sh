#!/bin/sh
# 仅从已核验的镜像和本项目浏览器脚本创建新的只读运行环境。
set -eu
umask 022
image=${1:?请指定镜像标识}
dest=${2:?请指定新的运行环境目录}
root=$(CDPATH='' cd -- "$(dirname -- "$0")/../.." && pwd)
test ! -e "$dest"
mkdir -p "$dest"/etc "$dest"/opt "$dest"/tmp "$dest"/dev "$dest"/proc "$dest"/workspace
id=$(docker create --network none "$image")
trap 'docker rm "$id" >/dev/null' EXIT
docker cp "$id:/usr" "$dest/"
docker cp "$id:/etc/fonts" "$dest/etc/"
docker cp "$id:/etc/ld.so.cache" "$dest/etc/"
docker cp "$id:/opt/browsers" "$dest/opt/"
docker cp "$id:/opt/npm-cache" "$dest/opt/"
cp -R "$root/scripts/game-import" "$dest/opt/game-agent"
ln -s usr/bin "$dest/bin"
ln -s usr/lib "$dest/lib"
ln -s usr/lib64 "$dest/lib64"
printf '127.0.0.1 localhost\n::1 localhost\n' > "$dest/etc/hosts"
printf 'runner:x:62141:62141::/tmp:/bin/sh\n' > "$dest/etc/passwd"
printf 'runner:x:62141:\n' > "$dest/etc/group"
printf 'hosts: files\n' > "$dest/etc/nsswitch.conf"
# 每次沙箱启动只读绑定根目录。缓存需允许非特权用户复制到本次命令的临时目录。
chmod -R a+rX,go-w "$dest/opt"
find "$dest" -type f -perm /6000 -exec chmod a-s '{}' +
