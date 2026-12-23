# Strapsight

Sleep and heart rate metrics from an Amazfit Helio Strap export, each with its method, uncertainty and limits.

> Early development: nothing to use yet. See the [specification](docs/spec.md) for what is being built.

Strapsight is unofficial, not affiliated with Zepp or Amazfit, and not a medical device.

## Development

You need [uv](https://docs.astral.sh/uv/), which also installs the right Python version for the project.

```
uv sync
uv run pre-commit install
uv run pytest
```

`pre-commit` runs the linter and type checker, and refuses CSV and ZIP files so that a real export cannot be committed by mistake.

Commit messages follow [Conventional Commits](https://www.conventionalcommits.org/en/v1.0.0/), for example `feat(ingest): read the export`. A hook checks the format.
