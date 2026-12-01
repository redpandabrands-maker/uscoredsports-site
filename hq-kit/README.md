# U Scored HQ publishing kit

`uscoredsports.com/hq/` is the password-protected internal area. Every page there is
encrypted with one shared password (StatiCrypt, AES), so the repo only ever holds ciphertext.

## Files
- `template.html`: the HQ page shell and design system (the CSS classes content may use).
- `password_template.html`: the branded unlock screen.
- `publish.mjs`: publishes, updates, archives and lists pages, and rebuilds the hub.
- `../.staticrypt.json`: shared salt. Never change it, or every saved login breaks.

## Publishing (from repo root)
```
export HQ_PASSWORD='…'          # ask the user; never write it to a file or commit it
node hq-kit/publish.mjs --list
node hq-kit/publish.mjs --area <area> --slug <slug> --title "…" --summary "…" --source "…" --content /tmp/hq-src/<slug>.html
node hq-kit/publish.mjs --archive --area <area> --slug <slug>
HQ_NEW_PASSWORD='…' node hq-kit/publish.mjs --rotate   # change the shared password (re-encrypts every page)
```
Areas: sales, advertising, inventory, finance, product, strategy (max 8 live pages each).
The script refuses a wrong password, refuses content files inside the repo, and refuses a 9th page in an area.

## House rules
1. HQ is for finalized work only. No drafts, scratch work, or one-off answers.
2. Publish only after the user explicitly approves this specific page.
3. Update before you add: if a page on that topic exists, re-publish the same slug.
4. One page per durable topic, with a stable slug (no dates in slugs).
5. Every page gets a one-line summary, a source line, and it states what period the numbers cover.
6. Content is an HTML fragment using only the template's classes. Raw data never enters the repo.
