# t3-fork

An independently maintained hirsaeki fork of [T3 Code](https://github.com/pingdotgg/t3code), a desktop,
web, and mobile interface for coding agents. This project is unofficial and is not affiliated with
or endorsed by T3 Tools, Inc.

The fork uses its own package name, app identifiers, URI scheme, icon, state directory, and release
endpoints. Original copyright and MIT license notices are preserved.

## Install

Use artifacts from [this fork's releases](https://github.com/hirsaeki/t3code/releases).
The npm launcher package is `t3-fork`; it downloads only the matching fork runtime.

```bash
curl -fsSL https://raw.githubusercontent.com/hirsaeki/t3code/main/scripts/install.sh | sh
```

On Windows:

```powershell
irm https://raw.githubusercontent.com/hirsaeki/t3code/main/scripts/install.ps1 | iex
```

Run `t3-fork` to start. These installers require a published fork release; publishing to npm or app
stores is a separate maintainer operation. Do not use upstream Homebrew/AUR packages to install
this fork. See [distribution configuration](docs/distribution.md) before publishing a build.

## Develop

Follow [the development guide](docs/operations/00_development.md) and [AGENTS.md](AGENTS.md).
The internal monorepo package names remain compatible with upstream scripts (`@t3tools/*`, `t3`).
The desktop build command is `vp run build:desktop`. Configure your own relay, authentication,
signing, and update services when needed; official hosted services are not fork defaults.

## Documentation

- [User documentation](docs/README.md)
- [Provider setup](docs/user/providers-acp.md)
- [Diagnostics and privacy controls](docs/user/telemetry.md)
- [License notices](docs/user/open-source-licenses.md)
- [Distribution identity, permissions and artwork ledger](docs/distribution.md)

## License and attribution

Source code is available under the [MIT license](LICENSE), retaining the original copyright.
The source license does not grant rights to T3 Tools names, logos, application icons, or trade dress.
The fork uses a new geometric icon and plain provider names/neutral glyphs. Dependencies and
optional tools retain their own licenses and account terms; packaged notices identify their
actual versions. This fork makes no claim to be an official T3 Code product.
