#!/bin/sh
# Starts the server as the unprivileged `node` user (uid 1000).
#
# The SQLite directory is usually a bind mount (./data), which Docker creates owned
# by root when it doesn't exist yet, and may hold files created by root (e.g. a
# restored backup). Starting as root lets us hand them to `node` first, so a fresh
# clone works without any manual mkdir/chown.
set -eu

if [ "$(id -u)" = "0" ]; then
  data_dir=$(dirname "${LEETPREP_DB_PATH:-/app/data/leetprep.db}")
  mkdir -p "$data_dir"
  find "$data_dir" ! -user node -exec chown node:node {} +
  exec env HOME=/home/node setpriv --reuid=node --regid=node --init-groups "$@"
fi

exec "$@"
