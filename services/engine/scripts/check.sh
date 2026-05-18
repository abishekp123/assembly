#!/bin/sh
set -eu
ruff check .
ruff format --check .
mypy assembly
python -m pytest -m 'not postgres'
