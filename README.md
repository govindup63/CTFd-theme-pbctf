# CTFd-theme-pbctf

Point Blank theme for [CTFd](https://github.com/CTFd/CTFd), built for PBCTF. Dark background, PB green (#37ff00), Lexend and JetBrains Mono, terminal-style challenge board. Based on the core theme bundled with CTFd 3.8.6.

## Preview

| Landing | Challenges |
|---|---|
| ![Landing](docs/screenshots/landing.png) | ![Challenges](docs/screenshots/challenges.png) |

| Challenge modal | Scoreboard |
|---|---|
| ![Challenge modal](docs/screenshots/challenge-modal.png) | ![Scoreboard](docs/screenshots/scoreboard.png) |

## Installation

Clone into the CTFd themes directory:

```
git clone https://github.com/govindup63/CTFd-theme-pbctf.git /opt/CTFd/CTFd/themes/pbctf
```

Then log in as admin and switch the theme under Admin Panel > Config > Themes.

For the PBCTF Kubernetes deployment, point the `git-clone-theme` initContainer at this repo with mount path `/opt/CTFd/CTFd/themes/pbctf` and restart:

```
kubectl rollout restart deployment/ctfd -n ctfd
```

## Run it locally

You don't need Docker. CTFd is a Flask app and runs fine from source with SQLite, which makes theme development fast: CSS shows on refresh, templates hot-reload.

Requirements: Python 3.10+ (3.11 recommended) and [uv](https://github.com/astral-sh/uv) (or plain venv + pip).

```bash
# 1. Get this theme
git clone https://github.com/govindup63/CTFd-theme-pbctf.git
cd CTFd-theme-pbctf

# 2. Get CTFd 3.8.6 next to it and link the theme in
git clone --depth=1 --branch=3.8.6 https://github.com/CTFd/CTFd.git ../ctfd-dev
ln -s "$(pwd)" ../ctfd-dev/CTFd/themes/pbctf

# 3. Install and run
cd ../ctfd-dev
uv venv --python 3.11 venv
uv pip install --python venv/bin/python -r requirements.txt
venv/bin/python serve.py --port 4000
```

Open http://localhost:4000, complete the one-time setup wizard (any values work; pick `pbctf` as the theme, or switch later in Admin Panel > Config > Themes). Add a couple of test challenges so the challenge board and scoreboard have something to show.

`serve.py` runs Flask in debug mode, so:

- CSS/JS/image changes: hard-refresh the browser (Cmd+Shift+R)
- Template changes: reload the page, Jinja picks them up automatically

## How the theme is put together

The built assets from the upstream core theme are kept as-is in `static/assets/`. The Point Blank skin is one hand-written stylesheet loaded after them:

- `static/css/pbctf.css` is the source of truth
- `static/css/pbctf.dev.css` and `static/css/pbctf.min.css` are copies. CTFd's theme asset route rewrites `.css` requests to `.dev.css` (debug) or `.min.css` (production), so all three must exist. After editing `pbctf.css`, run:

  ```
  cd static/css && cp pbctf.css pbctf.dev.css && cp pbctf.css pbctf.min.css
  ```

Template changes against upstream core:

- `templates/base.html`: forced dark mode, Google Fonts (Lexend, JetBrains Mono), pbctf.css link, theme-relative notification sound paths, Point Blank footer
- `templates/components/navbar.html`: PB mark as the default brand, light/dark toggle removed

Brand assets in `static/img/`: `mark.png` (navbar), `favicon.ico`, `hero.png` (pixel wordmark for the landing page), `logo.svg` (full wordmark).

No build step is needed for skin changes. The Vite config and `assets/` sources are kept from upstream in case a full asset rebuild is ever needed (for example to restyle the echarts scoreboard graph).

Note: the landing page content (hero image and Start Hacking button) is CTFd page content, not part of the theme. Set it under Admin Panel > Pages > index:

```html
<div class="jumbotron">
  <div class="container">
    <img src="/themes/pbctf/static/img/hero.png" alt="PBCTF" style="max-width:460px;width:85%;height:auto;">
  </div>
</div>
<div class="container text-center py-4">
  <a class="btn btn-primary btn-lg px-5" href="/challenges">Start Hacking</a>
</div>
```

## Compatibility

Built against CTFd 3.8.6. Should work on any 3.7+ release that ships the Bootstrap 5 core theme; older CTFd (3.5 and below) is untested.

## License

Point Blank modifications are MIT licensed (see [LICENSE](LICENSE)). The upstream CTFd core theme this is based on is Apache 2.0 (see [LICENSE-APACHE-2.0-upstream](LICENSE-APACHE-2.0-upstream)).
