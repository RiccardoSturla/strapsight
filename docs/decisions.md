# Decisions

Short notes on choices that are not obvious from the code. The ones about the metrics are in [Metrics](metrics.md).

## No database
Each person analyses their own export and the server does not need to keep anything afterwards. A full year of data, about 750,000 rows, is read from an encrypted ZIP in about 0.2 seconds with a peak of roughly 115 MB of memory. Reading the file again is cheaper than storing it, and not storing health data is the simplest way to protect it.

## Keeping an export is a choice
On a phone, choosing the file and typing its password at every visit is tiring. The version inside the browser can therefore keep one export, but only if asked.

It keeps the columns that the analysis reads instead of the ZIP. The ZIP would bring the profile with it, and would need its password stored next to it. The report is kept too, so that it appears at once; Python then calculates it again, because a newer version of the app may do it better.

Encryption with a key in the same browser would only look safer. A password chosen by the user would be real protection, but it would bring back the typing that this avoids, and the lock of the phone already asks for one. The server has no such option, because its container promises not to write.

## `pyzipper` for the ZIP
Zepp encrypts the export with AES-256, which `zipfile` in the standard library cannot open. The alternative was to ask people to extract the archive first, which leaves an unprotected copy of their health data on disk.

## Raw reading separated from interpretation
`ingest/export.py` only finds the files and checks their columns. Dates stay as text, because they mix time zones and contain values such as `24:10` that a date parser would reject or change silently. Interpreting them is a separate, separately tested step.

## Python 3.14
The newest version is 3.15, released recently. 3.14 is supported by every dependency and has had a year of fixes. `uv` installs it for the project only.

## `SLEEP_MINUTE` as the main sleep source
The two sleep files seem to disagree on almost every night. The cause is that `SLEEP_MINUTE` is dated one day late: moved back, nearly all nights match `SLEEP` to the minute. Three independent signals show which date is right: with the dates of `SLEEP`, steps during sleep nearly disappear, heart rate falls when sleep starts, and the resulting time zones match real trips.

`SLEEP_MINUTE` is used because regularity needs the state of every minute. `SLEEP` checks it and gives the time zone. The shift is measured in every export, because one export cannot show that it is always there.

## Agreement instead of guesses between time zones
When two nights have different UTC offsets, the clock changed somewhere in between. The moment could be guessed from jumps in the labels, but jumps appear only when travelling east, and a charging break of the right length looks the same. Instead, a minute gets a state only if every possible reading gives the same one. This recovers most of the time and never invents a state.

## Rules that adapt to the export
Settings and defects may differ between people. The date shift, the time zones and the heart rate interval are therefore measured in each export, and anything unrecognised is reported. Asking the user is the last resort, because most people cannot know how their files are written.

## Sleep needs heart rate
The strap sometimes records sleep while it charges. Such episodes can be recognised only when heart rate is missing, so sleep with heart rate for less than half of its minutes is left out and counted. Short sleep with plausible heart rate is kept: from the export alone it looks the same as a real nap, and removing it would be a guess.

## Uploads stay in memory
By default the web framework writes files over 1 MB to a temporary file on disk. The app uses its own setting so that this never happens, and a test records every file that Python opens for writing during an upload.

## A container that cannot write
The app promises not to keep the export, so its container has a read-only file system and no temporary folder. If a new version of a library started to write uploads to disk, the analysis would fail instead of leaving a copy behind. Docker also keeps the port on `127.0.0.1`: inside a container the app has to listen on every address, so the limit must be set outside it.

## A service for each mode
Private mode could be a variable to set before starting, but the way to set one differs between Windows and the other systems, and a typing mistake would start the demo without saying why. With two services the command is the same everywhere, and a wrong name is an error.

## Python inside the browser for phones
A phone has neither Python nor Docker, and sending an export to an online server would break the main promise. [Pyodide](https://pyodide.org) runs the same Python code inside the browser, so there is one implementation of every metric. Writing them again in JavaScript would mean two versions to keep equal.

The price is a download of about 25 MB and slower analyses. The compiled libraries have the versions that Pyodide provides, which are older than those of the server, so CI compares the two reports on the same export.

Docker stays the main way on a computer: it depends on no website.

## The page cannot contact other sites
In the browser version the app comes from a website, so the promise that the export stays on the device must not depend on trust in the libraries. A Content Security Policy blocks every other site. A worker loaded from its own address would not follow the policy of the page, and Python runs in a worker, so the worker is started in a way that inherits it. A test tries to contact another site from both.
