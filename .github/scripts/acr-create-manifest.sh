#!/bin/sh
set -euo pipefail

if command -v apk >/dev/null 2>&1; then
  apk add --no-cache docker-cli >/dev/null
elif command -v apt-get >/dev/null 2>&1; then
  apt-get update >/dev/null
  apt-get install -y docker.io >/dev/null
fi

images="$ACR_IMAGES"
login_server="$ACR_LOGIN_SERVER"
manifest="$ACR_MANIFEST"

for image in $(echo "$images" | tr ',' ' '); do
  docker pull "${login_server}/${image}"
done

refs=""
for image in $(echo "$images" | tr ',' ' '); do
  refs="$refs ${login_server}/${image}"
done

# shellcheck disable=SC2086
docker manifest create "${login_server}/${manifest}" $refs
docker manifest push "${login_server}/${manifest}"
docker manifest inspect "${login_server}/${manifest}"
