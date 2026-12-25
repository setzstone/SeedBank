# SeedBank finds

Takes a find straight from Ferro, holds it, and gives the bank's owner a page to approve or decline it. An approved find is
filed as an approved submission, and the approve step in `.github/workflows/ingest.yml` plants it.

It runs on Cloudflare Workers, built from this folder on each push to `main`.

## Set it up

1. In Cloudflare: Workers & Pages, Create application, GitHub, and pick this repository.
2. Name it `seedbank-finds` (it has to match `wrangler.jsonc`), set the root directory to `receiver`, leave the build
   command empty, and deploy.
3. In its Settings, under Variables and Secrets, add two of the type Secret:
   - `REVIEW_PASSWORD`: opens the review page, 12 characters or more.
   - `GITHUB_KEY`: a fine-grained GitHub token for this repository alone, with Issues: read and write.
4. Open its `workers.dev` address, sign in, and press Send a test.
5. Put that address, ending in `/submit`, in `RECEIVE` in `scripts/feed.mjs`, and run `node scripts/feed.mjs`.

Neither secret belongs in this repository.
