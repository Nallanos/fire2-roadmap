#!/bin/sh
# Compile puis lance les trois MTU, trois fois chacun (256 Mio, GOMAXPROCS=2).
set -e
cd "$(dirname "$0")"
B=$(mktemp)
go build -o "$B" .
for m in 1280 1500 9000; do for i in 1 2 3; do GOMAXPROCS=2 "$B" 268435456 "$m"; done; done
rm -f "$B"
