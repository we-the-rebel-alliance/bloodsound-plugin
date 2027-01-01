# Release

Compute the next unused patch from release tags and spent versions. Update both package files, the installation examples and the changelog. Rebuild the committed distribution and run [all checks](testing.md). Merge through a pull request.

The caller grants the release job `contents: write` and `actions: read`. GitHub checks the permissions of every nested job in the shared workflow, including the optional extra build when it is skipped. Keep the release caller test in sync with the pinned workflow.

With approval, create an annotated `v<version>` tag on a green commit of `master`. The workflow calls `reusable-plugin-release.yml@b05dc2ef3d171ecce412b4bae157f82f879744ac` from the organisation. It checks the package version and publishes the tarball, `conformance.json` and `SHA256SUMS` on GitHub. Verify the tag, release digests and unpacked files against that commit. Do not move a released tag.
