# Strapsight

Sleep and heart rate metrics from an Amazfit Helio Strap export, each with its method, uncertainty and limits.

> Early development. See the [specification](docs/spec.md) for what is being built.

Strapsight is unofficial, not affiliated with Zepp or Amazfit, and not a medical device.

## Run it

You need [Docker](https://docs.docker.com/get-started/get-docker/). Download this repository, open a terminal in its folder and choose one of the two modes. The first start takes a few minutes, because it builds the app.

| Command | Mode |
|---|---|
| `docker compose up` | Demo, with the data of an invented person |
| `docker compose up private` | The same, and you can open your own export |

Then open `http://localhost:8000`. Press Ctrl+C in the terminal to stop.

Your export is processed in memory on your computer and nothing is kept. Only your computer can reach the app, and the container cannot write to its disk.

- **After an update** of the repository, add `--build` to the command.
- **If port 8000 is in use**, for example by the other mode, stop that program or set `STRAPSIGHT_PORT` to another number in a file named `.env`.

## Development

You need [uv](https://docs.astral.sh/uv/), which also installs the right Python version for the project.

```
uv sync
uv run pre-commit install
uv run pytest
```

To start the app without Docker, you also need [Node.js](https://nodejs.org/) to build the interface:

```
npm --prefix web ci
npm --prefix web run build
uv run strapsight
```

While working on the interface, `npm --prefix web run dev` reloads it at every change and passes requests to the running app. After a change to the API, `npm --prefix web run types` updates its TypeScript types.

This starts the demo. Set the environment variable `STRAPSIGHT_MODE` to `private` to also open a real export.

`pre-commit` runs the linter and type checker, and refuses CSV and ZIP files so that a real export cannot be committed by mistake.

Commit messages follow [Conventional Commits](https://www.conventionalcommits.org/en/v1.0.0/), for example `feat(ingest): read the export`. A hook checks the format.
