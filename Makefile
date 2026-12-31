.DEFAULT_GOAL := web
.PHONY: web check
PORT ?= 0

web:
	exec python3 scripts/serve-web.py --port "$(PORT)" $(WEB_ARGS)

check:
	@set -e; for file in src/*.js; do node --input-type=module --check < "$$file"; done
	@set -e; for file in scripts/*.mjs; do node --check "$$file"; done
	@set -e; for file in config/*.json; do python3 -m json.tool "$$file" >/dev/null; done
	python3 scripts/serve-web.py --help
	git diff --check
	git diff --cached --check
