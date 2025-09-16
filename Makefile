init-python-env:
	uv venv
install-main:
	uv sync --no-group dev
install-all:
	uv sync
build-doc:
	mkdocs build
serve-doc:
	mkdocs serve
precommit-run:
	pre-commit run --all-files
deploy-finch:
	CDK_DOCKER=finch npx cdk deploy $(if $(PROFILE),--profile $(PROFILE))
