# Decisions

Short notes on choices that are not obvious from the code.

## No database
Each person analyses their own export and nothing needs to be kept afterwards. A full year of data, about 750,000 rows, is read from an encrypted ZIP in about 0.2 seconds with a peak of roughly 115 MB of memory. Reading the file again is cheaper than storing it, and not storing health data is the simplest way to protect it.

## `pyzipper` for the ZIP
Zepp encrypts the export with AES-256, which `zipfile` in the standard library cannot open. The alternative was to ask people to extract the archive first, which leaves an unprotected copy of their health data on disk.

## Raw reading separated from interpretation
`ingest/export.py` only finds the files and checks their columns. Dates stay as text, because they mix time zones and contain values such as `24:10` that a date parser would reject or change silently. Interpreting them is a separate, separately tested step.

## Python 3.14
The newest version is 3.15, released recently. 3.14 is supported by every dependency and has had a year of fixes. `uv` installs it for the project only.
