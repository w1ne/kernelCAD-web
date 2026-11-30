#!/usr/bin/env sh
set -eu
node --import tsx docs/demos/swept-static-pairs-20261130/capture-demo.mts
python3 docs/demos/swept-static-pairs-20261130/render-demo.py
