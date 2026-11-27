#!/bin/bash
# Resumable download of the two Gdańsk University of Technology datasets (CC BY 4.0).
# Retries until the file size stops growing and curl exits 0.
mkdir -p "$(dirname "$0")/../real-public/downloads" && cd "$(dirname "$0")/../real-public/downloads"
get() {
  local url="$1" out="$2"
  for i in $(seq 1 60); do
    curl -sS -L -C - --connect-timeout 30 --retry 5 --retry-delay 5 -o "$out" "$url" && { echo "$(date) done $out"; return 0; }
    echo "$(date) retry $i $out ($(stat -f%z "$out" 2>/dev/null) bytes)"; sleep 10
  done
  return 1
}
get "https://mostwiedzy.pl/pl/open-research-data/images-of-lego-bricks,621102628628263-0/download" "LEGO_extracted.zip" &
get "https://mostwiedzy.pl/en/open-research-data/tagged-images-with-lego-bricks,202309140833448152311-0/download" "tagged1.zip" &
wait
echo "$(date) all downloads finished"
# then: unzip LEGO_extracted.zip -d ../images ; unzip tagged1.zip -d ../tagged ; rm *.zip
#       python eval/real_public.py ; python eval/real_public.py masks
