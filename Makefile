init-python-env:
	python3.12 -m venv .venv
install-formatter:
	.venv/bin/pip install -U pip
	.venv/bin/pip install black isort
install-doc-requirements:
	.venv/bin/pip install -U pip
	.venv/bin/pip install -U mkdocs "mkdocstrings[python]" mkdocs-material
build-doc:
	mkdocs build
serve-doc:
	mkdocs serve