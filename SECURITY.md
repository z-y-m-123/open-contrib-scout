# Security policy

## Supported versions

Security fixes are prepared for the latest code on the default branch.

## Reporting a vulnerability

Please use GitHub's private vulnerability reporting for this repository when it is enabled. If private reporting is unavailable, contact the maintainers privately before publishing details. Do not include secrets, provider keys, private repository content, or exploit instructions in a public issue.

OpenContrib Scout currently listens on loopback for local development and uses a read-only GitHub token if one is configured. It does not execute repository code or perform GitHub write operations. Treat local plan files as unencrypted data and do not store secrets in them.
