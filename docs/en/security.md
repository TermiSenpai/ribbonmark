# Security

*[En castellano](../es/security.md)*

## Tell us about a problem

Do not open a public issue. [Report it in private](https://github.com/TermiSenpai/ribbonmark/security/advisories/new), or open **Security → Report a vulnerability** in the repository. Only the maintainers see it. Say how to repeat it and what somebody could do with it. You can write in English or in Spanish.

We try to answer within a week. Once it is corrected, a new version comes out with a notice that thanks you, unless you prefer not to appear.

Only the last version receives corrections.

## What the app protects

- Nobody sees a work, its media, its covers or a search result of a library that they cannot open. The server answers as if it did not exist.
- Passwords are kept with Argon2id. Sessions can be closed from another device, and wrong attempts are limited.
- An imported file is read in another process, with a limit of memory, and its HTML is cleaned.
- An extension runs apart, without disk or network of its own. The server makes its requests, and only to the addresses that it declares. The home network is closed to it, except for the exact addresses that whoever administers writes.
- Watched folders are never modified.

## What depends on you

- Without HTTPS, what is sent over your network can be read by others in it. [The installation guide](install.md#a-secure-address) says how to have it.
- Whoever administers the server can read its database and its copies. They are not encrypted, and they hold the passwords of the catalogs that you add.
- Install only extensions from people you trust.
