PORT ?= 8000
.DEFAULT_GOAL := serve

.PHONY: serve check push
serve:
	exec python3 scripts/serve-web.py --port "$(PORT)"

check:
	@set -e; for file in src/*.js; do node --input-type=module --check < "$$file"; done
	@set -e; for file in scripts/*.mjs; do node --check "$$file"; done
	@set -e; for file in config/*.json; do python3 -m json.tool "$$file" >/dev/null; done
	python3 scripts/serve-web.py --help
	git diff --check
	git diff --cached --check

push:
	git push gitlab main
	git push github main
