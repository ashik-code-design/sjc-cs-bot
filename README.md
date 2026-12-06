# SJC Computer Science Department Q&A

A small TF-IDF retrieval "model" that answers **only** about the Department of
Computer Science, St. Joseph's College (Autonomous), Tiruchirappalli. Anything
outside that data gets a polite out-of-scope reply.

## Layout
- `site/` – static web app (`index.html`, `engine.js`, `data/cs_department.json`)
- `scraper/scrape_cs.py` – refreshes the dataset from the live CS pages
- `tests/test.js` – `node tests/test.js`
- `.github/workflows/pages.yml` – tests, refreshes data, deploys to GitHub Pages

## Run locally
    node tests/test.js
    cd site && python -m http.server 8000     # open http://localhost:8000
    pip install -r scraper/requirements.txt && python scraper/scrape_cs.py

## Deploy on GitHub
    git init && git add . && git commit -m "Initial commit"
    git branch -M main
    git remote add origin https://github.com/<you>/sjc-cs-bot.git
    git push -u origin main
Then: repo **Settings -> Pages -> Source: GitHub Actions**. The site appears at
`https://<you>.github.io/sjc-cs-bot/`.

## Data note
The seed data comes from the saved page (alumni, placements, contact details).
It has no faculty/syllabus info; the scraper adds whatever the live CS pages expose.
