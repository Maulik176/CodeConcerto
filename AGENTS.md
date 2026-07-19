# Repository guidance

## Landing-page assets

- [`public/assets/`](./public/assets/) is the canonical directory for landing-page images and other static visual content. Next.js and Vinext publish it at the `/assets/` URL path.
- Store generated landing-page illustrations in [`public/assets/illustrations/`](./public/assets/illustrations/) as descriptive, kebab-case WebP files and reference them in application code with `/assets/illustrations/<filename>`.
- Non-hero landing-page imagery must use project-owned local assets rather than remote stock-photo URLs.
- Preserve existing hero imagery when a request explicitly excludes the hero section.
