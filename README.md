# CTFd-theme-pbctf

Point Blank theme for CTFd, used for PBCTF. Dark background, PB green (#37ff00), Lexend and JetBrains Mono. Based on CTFd's core theme (the core-beta lineage) as bundled with CTFd 3.8.6.

## How it works

The built assets from the upstream core theme are kept as-is in `static/assets/`. The Point Blank skin lives in one hand-written stylesheet, loaded after the core CSS:

- `static/css/pbctf.css` is the source of truth
- `static/css/pbctf.dev.css` and `static/css/pbctf.min.css` are copies. CTFd's theme asset route rewrites `.css` requests to `.dev.css` (debug) or `.min.css` (production), so all three must exist. After editing `pbctf.css`, run:

  ```
  cd static/css && cp pbctf.css pbctf.dev.css && cp pbctf.css pbctf.min.css
  ```

Template changes against upstream core:

- `templates/base.html`: forced dark mode, Google Fonts (Lexend, JetBrains Mono), pbctf.css link, theme-relative notification sound paths, Point Blank footer
- `templates/components/navbar.html`: Point Blank wordmark as the default brand, light/dark toggle removed
- `static/img/logo.svg`: Point Blank wordmark

No build step is needed for skin changes. The Vite config and `assets/` sources are kept from upstream in case a full asset rebuild is ever needed (for example to restyle the echarts scoreboard graph).

## Installation

Clone into the CTFd themes directory and select it in Admin Panel > Config > Themes:

```
git clone https://github.com/point-blank-dsce/CTFd-theme-pbctf.git /opt/CTFd/CTFd/themes/pbctf
```

In the PBCTF Kubernetes deployment this is done by the `git-clone-theme` initContainer; point it at this repo and mount path `/opt/CTFd/CTFd/themes/pbctf`, then `kubectl rollout restart deployment/ctfd -n ctfd`.

## Local development

Run CTFd 3.8.6 from source and symlink this repo in:

```
git clone --depth=1 --branch=3.8.6 https://github.com/CTFd/CTFd.git ctfd-dev
ln -s "$(pwd)" ctfd-dev/CTFd/themes/pbctf
cd ctfd-dev
uv venv --python 3.11 venv && uv pip install --python venv/bin/python -r requirements.txt
venv/bin/python serve.py --port 4000
```

CSS changes show on refresh. Template changes hot-reload too since serve.py runs Flask in debug mode.

Compatible with CTFd 3.8.6.
