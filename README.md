# Strapsight

Sleep and heart rate metrics from an Amazfit Helio Strap export, each with its method, uncertainty and limits.

> Early development: the analysis and its API work, the interface does not exist yet. See the [specification](docs/spec.md) for what is being built.

Strapsight is unofficial, not affiliated with Zepp or Amazfit, and not a medical device.

## Development

You need [uv](https://docs.astral.sh/uv/), which also installs the right Python version for the project.

```
uv sync
uv run pre-commit install
uv run pytest
```

To start the API on `http://localhost:8000`, with synthetic data only:

```
uv run strapsight
```

Set the environment variable `STRAPSIGHT_MODE` to `private` to also accept a real export. The file is processed in memory on your computer.

`pre-commit` runs the linter and type checker, and refuses CSV and ZIP files so that a real export cannot be committed by mistake.

Commit messages follow [Conventional Commits](https://www.conventionalcommits.org/en/v1.0.0/), for example `feat(ingest): read the export`. A hook checks the format.
