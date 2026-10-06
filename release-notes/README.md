# Release notes

The text customers read on their workspace's **Changelog** page. One file per
release, named for the release date in UTC, the same value the release workflow
uses as the tag:

    release-notes/2026-10-04.md

Write it **before** you run the *Release Worker Artifact* workflow. The workflow
publishes that file as the release body.

With no file for the day, the workflow drafts one for you: when the
`RELEASE_NOTES_API_KEY` repository secret is set, an AI model rewrites the
commit messages since the previous release into short, user-facing notes
(`scripts/release-notes.ts`). It keeps things high level, skips anything
customers can't see, and reduces security work to a single generic line. A free
Google AI Studio key is enough for the default setup; set the
`RELEASE_NOTES_BASE_URL` and `RELEASE_NOTES_MODEL` repository variables to use
another OpenAI-compatible provider. The commit subjects are sent to that
provider.

If there is no key, the draft fails, or nothing in the commits is
customer-visible, the release says "Improvements and fixes to keep your
workspace running smoothly." A hand-written file always takes precedence, so
read the draft in the release and write the file yourself when the wording
matters.

## How to write one

Write for the person using RenoVote, not for the developer who built it.

- Say what they can now do, or what stopped being annoying. Skip file names,
  commit hashes, library names and the build process.
- Short bullets under a few plain headings. Leave a heading out if it is empty.
- One line each. If it needs a paragraph, it probably belongs in the docs.
- Don't mention things customers can't see (refactors, tests, tooling).

```md
### New
- Share a project's photos with a link, no sign-in needed.

### Improved
- The budget page loads faster when a project has a lot of items.

### Fixed
- Uploaded photos no longer rotate sideways on some phones.
```

The technical details (commit, assets) are in the workflow run's summary, not in
the release, so they never reach the changelog.
