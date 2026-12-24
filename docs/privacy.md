# Privacy

A Zepp export holds months of health data: when you sleep, when you are away from home, how your heart behaves. This page says what Strapsight does with it, how that is checked, and what it cannot protect.

## The path of your data
1. You choose the ZIP file in the browser. The browser keeps the file and its password in memory.
2. The browser sends both to Strapsight, which runs on the same computer.
3. Strapsight opens the ZIP in memory and reads five tables: `SLEEP`, `SLEEP_MINUTE`, `HEARTRATE_AUTO`, `ACTIVITY_MINUTE` and `SPORT`. `USER`, which holds your name and birthday, is never opened.
4. It sends the report back, then releases the file and the password.
5. Your age is asked only for the body age, and only if you want it. It is treated like the other settings: never logged or stored.
6. When you change a setting, the browser sends the file again, because nothing was kept.

In the version that runs inside the browser there is no second step: Python works in the page, so the file is not sent to any server. The website only delivers the app.

"Close it" at the top of the page, or closing the page itself, makes the browser forget the file. Your ZIP stays where you saved it: Strapsight does not change or delete it.

## What is guaranteed, and how it is checked

| Guarantee | Checked by |
|---|---|
| The demo cannot receive files | `test_demo_has_no_way_to_upload`, and the container started in CI |
| A missing or wrong setting starts the demo, never private mode | `test_wrong_configuration_starts_the_demo` |
| The upload is not written to disk | `test_upload_is_never_written_to_disk`, and a container with a read-only file system |
| The upload is released after the answer, also after an error | `test_upload_is_released_after_the_answer` |
| `USER` is never opened | `test_user_file_is_never_opened` |
| Logs hold no values, file names, settings or passwords | `test_nothing_about_the_request_is_logged`, `test_unexpected_error_is_logged_without_its_text` |
| Only this computer can connect | The published ports of the container, checked in CI |
| Another website cannot reach private mode under a name of its own | `test_private_mode_answers_only_to_local_names` |
| The page loads nothing from other servers | `test_answers_are_not_cached_and_pages_load_nothing_from_outside` |
| The browser is told not to store the report | The same test |

For the version inside the browser, `web/browser/check.mjs` uses the real page in Chrome and checks that:
- nothing is sent while an export is analysed;
- neither the page nor Python can contact another site;
- it also works with the website switched off.

The copy that the browser keeps for offline use holds only the files of the app. The browser also remembers the order of the parts of the Year page, which says nothing about your data.

The tests are in `tests/test_api.py` and `tests/test_export.py`, the container checks in `.github/workflows/ci.yaml`.

## What it cannot protect
- **Your computer.** Other people who use it, other programs and browser extensions may see the file or the open page.
- **Memory moved to disk.** When memory runs low, the operating system may write part of it to disk. Strapsight cannot prevent that; an encrypted disk helps.
- **Other ways to start it.** The limit to this computer comes from `compose.yaml`, or from the default settings without Docker. Changing the address or the port mapping can open the app to your network.
- **The website, in the version inside the browser.** Whoever controls the site can change the app that it delivers. Use an address that you trust, or your own.
- **A copy that you share.** A screenshot of the report is health data too.

Strapsight has no code that contacts other computers while it runs, but nothing blocks the container from doing so. Building it downloads the base images and the libraries.

## If you report a problem
Do not attach your export, a part of it or a screenshot of your report. Describe the problem, and if you can, show it with the demo.
