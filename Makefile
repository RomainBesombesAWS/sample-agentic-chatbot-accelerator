init-python-env:
	uv venv
install-python-packages:
	uv sync
precommit-run:
	pre-commit run --all-files
deploy-finch:
	CDK_DOCKER=finch npx cdk deploy $(if $(PROFILE),--profile $(PROFILE))
