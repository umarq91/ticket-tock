# GitHub delivery

Prepared 30 December 2026 for https://github.com/umarq91/ticket-tock.

The repository was empty before this delivery. The project source, assets, design files, backend contracts and mobile developer prompt are published as a complete snapshot on main and feature/resale-mvp.

The execution environment refused writes to the original checkout's .git metadata and could not resolve GitHub for a shell Git push. The connected GitHub service was used to publish the snapshot. The original checkout's branch, index and commits were left unchanged. This delivery does not deploy the application.

The GitHub commit graph tracks the published source snapshot and subsequent delivery changes. The original local Git history was not imported. An additional historical bundle was blocked by automatic approval review because publishing historical repository contents to a public repository can expose sensitive information. The original history remains in the local repository and temporary publishing copy. No historical bundle is included in GitHub.

Local environment files, dependencies, build output, private agent worktrees and generated design previews are excluded. The design archive, source assets, fonts and font licenses are included. Credentials are not part of the handoff. Obtain deployment configuration through the project's normal private channel.

The mobile developer should start with [MOBILE_API_AUDIT.md](MOBILE_API_AUDIT.md) and use [MOBILE_DEVELOPER_AGENT_PROMPT.md](MOBILE_DEVELOPER_AGENT_PROMPT.md) with their agent. The existing backend validation passed 312 tests, TypeScript and a webpack production build. Actual mobile device flows, verified email delivery and a Mexican seller payout still need acceptance testing against the matching deployed backend.
