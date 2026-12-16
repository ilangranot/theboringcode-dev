# The Boring Code Dev

> If code should be only one thing, then it should be boring.

Point your agent to [theboringcode.dev](https://theboringcode.dev/llms.txt)

## The Torah

- [00_educate_yourself.md](content/the_torah/00_educate_yourself.md)
- [01_naming.md](content/the_torah/01_naming.md)
- [02_minimal_loc.md](content/the_torah/02_minimal_loc.md)
- [03_structure.md](content/the_torah/03_structure.md)
- [04_docs.md](content/the_torah/04_docs.md)

All in one file: [the_torah.md](https://theboringcode.dev/the_torah.md). For agents: [llms.txt](content/llms.txt).

## Run it

```sh
npm install
npm run dev      # build + local server
npm run deploy   # build + deploy to Cloudflare Workers
```

`content/` is the source; `scripts/build.mjs` builds it into `public/`; `src/index.js` is the Worker. Logos: `npm run logos` (`brand/make_logos.py`).

Licensed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/): use it, change it, credit theboringcode.dev.
