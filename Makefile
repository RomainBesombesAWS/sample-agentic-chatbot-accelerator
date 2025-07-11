init-python-env:
	uv venv
install-main:
	uv sync --no-dev
install-all:
	uv sync
build-doc:
	mkdocs build
serve-doc:
	mkdocs serve
precommit-run:
	pre-commit run --all-files
