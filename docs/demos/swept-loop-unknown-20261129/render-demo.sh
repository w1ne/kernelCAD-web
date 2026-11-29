#!/usr/bin/env sh
set -eu
node --import tsx docs/demos/swept-loop-unknown-20261129/capture-demo.mts
python3 docs/demos/swept-loop-unknown-20261129/render-demo.py
