---
name: commenting
description: When a code comment is allowed in this repo. The default is no comment. Use it before you write any comment, and as the final pass over a diff.
---

# Comments

The default is no comment. Code must be clear from its names and structure.

A comment is permitted only for a fact that the reader cannot find in this repo:

- An external behaviour: a runtime or platform limit, a CLI or vendor quirk, a rate limit.
- A config value or setting whose reason is outside the code.

These are not reasons for a comment:

- Design choices and business rules. Put them in the commit message or the PR.
- What the code does. Rename or extract instead.
- The history of the change (`// X did not work, so Y`).
- Issue numbers and people's names.
- Prose docblocks on files, tests, functions, or methods.

```js
// exec hands back at most 8 MiB
const MAX_CHART_BYTES = 8 * 1024 * 1024;
```

Before you report work done, find each comment you added. Delete it unless it fits one of the two permitted cases.
