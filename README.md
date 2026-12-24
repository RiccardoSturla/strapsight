# Strapsight

Sleep and heart rate metrics from an Amazfit Helio Strap export, each with its method, uncertainty and limits.

**[Try the demo](https://riccardosturla.github.io/strapsight/)** in the browser, with nothing to install. It opens on the data of an invented person, and can also read your own export without sending it anywhere.

![A wheel with one ray for every night of a year in the demo, and below it tiles with body age, heart rate asleep and sleep regularity](docs/images/year.png)

*The demo: a year in the life of an invented person.*

The Zepp app shows scores. Strapsight shows where a number comes from: the formula, its source, how much it could change with other days, how many days were left out and what it cannot tell. When the data are not enough, it gives the reason instead of a number.

It is unofficial, not affiliated with Zepp or Amazfit, and not a medical device.

## What it measures

| Metric | Question | Method |
|---|---|---|
| Sleep regularity | How alike are your days? | Sleep Regularity Index, Phillips et al. 2017 |
| Social jet lag | How much later do you sleep on free days? | Midpoints of sleep, Roenneberg et al. 2019 |
| Chronotype | Are you an early or a late bird, compared with 53,689 people? | Midpoint of sleep on free days, Fischer et al. 2017 |
| Body age | How many years do your heart, activity, sleep and weight add or take away? | Experimental: published hazard ratios turned into years, Spiegelhalter 2016 |
| Sleep debt | How far are the last 14 days from your target? | A simple sum, not a validated measure |
| Heart rate asleep | Was last night like your other nights? | Percentiles of your own nights |
| What moved your nights | Is your heart rate asleep different after a workout, a late evening or many steps? | A comparison of your own nights, not an experiment |
| Workouts | How did your heart work, compared with the same type of workout? | Percentiles of your own workouts |
| Active minutes | How much do you move in a week? | 100 steps a minute, Tudor-Locke et al. 2018, next to the WHO recommendation |
| Heart rate rhythm | What is the level, size and timing of your average day? | Cosinor, Cornelissen 2014 |

![Social jet lag in the demo: circles before workdays and diamonds before free days, with the two averages](docs/images/social-jet-lag.png)

[Metrics](docs/metrics.md) explains every calculation, with its sources, its limits and the reasons for our choices.

Before any metric, the export has to be repaired. In the one examined so far, one of the sleep files is dated a day late, some times are in UTC and others are local with no time zone, and clock changes leave days with 25 hours. Strapsight measures these defects in each export and shows what it found on the data quality page. How it does this is in the [specification](docs/spec.md), and the reasons for the technical choices are in the [decisions](docs/decisions.md).

## Run it

The [online version](https://riccardosturla.github.io/strapsight/) needs nothing. To run the app on your own computer, you need [Docker](https://docs.docker.com/get-started/get-docker/). Download this repository, open a terminal in its folder and choose one of the two modes. The first start takes a few minutes, because it builds the app.

| Command | Mode |
|---|---|
| `docker compose up` | Demo, with the data of an invented person |
| `docker compose up private` | The same, and you can open your own export |

Then open `http://localhost:8000`. Press Ctrl+C in the terminal to stop.

Your export is processed in memory on your computer and nothing is kept. Only your computer can reach the app, and the container cannot write to its disk. [Privacy](docs/privacy.md) explains the path of your data, how each promise is checked and what the app cannot protect.

- **After an update** of the repository, add `--build` to the command.
- **If port 8000 is in use**, for example by the other mode, stop that program or set `STRAPSIGHT_PORT` to another number in a file named `.env`.

### On a phone

Open **https://riccardosturla.github.io/strapsight/**. This version runs entirely inside the browser, with no server: Python itself works in the page, and your export never leaves the phone.

On Android, choose "Install app" or "Add to Home screen" in the menu of Chrome. The first start downloads about 25 MB, and from then on it also works without a connection. If you tick "Keep it on this device", your export opens by itself the next time; it is [saved only on the phone](docs/privacy.md#if-you-choose-to-keep-it), and you can delete it there. It has been installed and used on one Android phone; Safari has not been tried.

## Limits
- Only one real export has been examined. Other exports may have defects that are not known yet.
- Sleep and heart rate are estimates of the strap, and the metrics inherit its errors.
- The ranges cover the variation between days, not those errors. With little data they are too narrow.
- The export has no heart rate variability, blood oxygen or skin temperature, so nothing here uses them.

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

`npm --prefix web run build:browser` builds the version without a server in `web/dist-browser`, a folder that any website can serve over HTTPS. `npm --prefix web run check:browser` tries it in Chrome, which must be installed. Every change to `main` that passes the checks is published on GitHub Pages.

While working on the interface, `npm --prefix web run dev` reloads it at every change and passes requests to the running app. After a change to the API, `npm --prefix web run types` updates its TypeScript types.

This starts the demo. Set the environment variable `STRAPSIGHT_MODE` to `private` to also open a real export.

`pre-commit` runs the linter and type checker, and refuses CSV and ZIP files so that a real export cannot be committed by mistake.

Commit messages follow [Conventional Commits](https://www.conventionalcommits.org/en/v1.0.0/), for example `feat(ingest): read the export`. A hook checks the format.
