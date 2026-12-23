# Decisions

Choices made and why, including things that failed. Newest at the bottom of each section.

## Environment

- The build container's network allows npm, GitHub raw files and `storage.googleapis.com`, but at the start of the project blocked Openverse, Wikimedia Commons and Pexels. So work that needs no photos (skull, forms, Loomis lesson, color math) was built before the starter pack, although the build order puts the starter pack in stage 1.

## App structure

- Hash routing (`#/loomis?photo=starter:portraits-01`), hand written. A static host needs no rewrite rules and a photo can be opened in any tool by link.
- Interface colors are pure neutral grays. It satisfies "neutral mid-gray around images" and makes "never use color alone" true by construction.
- The Loomis construction is one pure geometry module drawn by one 2D renderer, used by the lesson, the photo fit and the pen direction field, so all three always agree.
