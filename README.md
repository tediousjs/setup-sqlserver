# Setup SQL Server Action

This action installs SQL Server on Windows based GitHub Actions runners, so your
workflow can test against a real SQL Server instance. It can also install the
latest cumulative update, the ODBC driver and the SQL Server Native Client.

The action only runs on Windows runners.

## Quick start

This workflow installs the latest supported version of SQL Server and runs a
query:

```yaml
name: Test

on: push

jobs:
  test:
    runs-on: windows-latest
    steps:
      - name: Install SQL Server
        id: sqlserver
        uses: tediousjs/setup-sqlserver@v4

      - name: Query SQL Server
        env:
          SQLCMDPASSWORD: ${{ steps.sqlserver.outputs.sa-password }}
        run: sqlcmd -S localhost -U sa -b -Q "SELECT @@VERSION"
```

Later steps in the job can connect to `localhost` on port 1433 as `sa`, with the
password from the `sa-password` output. The [default password](#sa-password) is
public, so set your own on a runner that other machines can reach.

## Supported versions

Set `sqlserver-version` to choose the version. The default, `'latest'`, selects
2025. A `sql-` prefix also works, for example `'sql-2022'`.

| Version | Edition | Runner OS | Cumulative updates |
| --- | --- | --- | --- |
| `2025` | Standard Developer | Any (tested on Windows Server 2022 and 2025) | Yes |
| `2022`, `2019`, `2017`, `2016` | Developer | Any (tested on Windows Server 2022 and 2025) | Yes |
| `2014`, `2012`, `2008` | Express with Advanced Services | Windows Server 2019, Windows 10, or older | No |

GitHub-hosted runners no longer offer Windows Server 2019. To attempt 2014, 2012
or 2008 on a newer runner, set `skip-os-check: true`.

Microsoft supports SQL Server on x64 only, so use an x64 runner. On an ARM64
runner, such as `windows-11-arm`, 2025 installs in x64 emulation, but setup of
2022, 2019, 2017 and 2016 fails. The action stops before it downloads these
versions, unless you set `skip-os-check: true`. The installers that `odbc-version`
and `native-client-version` use fail on ARM64 too.

```yaml
- name: Install SQL Server 2022
  uses: tediousjs/setup-sqlserver@v4
  with:
    sqlserver-version: '2022'
    install-updates: true
```

## Inputs

All inputs are optional. This example shows each one with its default value, as
defined in [action.yml](./action.yml):

<!-- start usage -->
```yaml
- uses: tediousjs/setup-sqlserver@v4
  with:
    # Skip the checks of the operating system, its version and the processor type that
    # stop an installation attempt early.
    # Default: false
    skip-os-check: false

    # SQL Server version: 2008, 2012, 2014, 2016, 2017, 2019, 2022, or 2025. "latest"
    # selects 2025. 2008, 2012 and 2014 only pass the OS check on Windows Server 2019,
    # Windows 10, or older. GitHub-hosted runners are all newer; set skip-os-check to
    # attempt them there.
    # Default: latest
    sqlserver-version: 'latest'

    # Version of native client to install. Only 11 is supported.
    native-client-version: ''

    # Version of ODBC to install. Supported versions: 17 (installs 17.12.1.1) and 18
    # (installs 18.7.1.1). A newer build that is already installed stays.
    odbc-version: ''

    # The SA user password to use. It must not contain a double quote, which SQL
    # Server setup cannot pass on.
    # Default: yourStrong(!)Password
    sa-password: 'yourStrong(!)Password'

    # The database collation to use.
    # Default: SQL_Latin1_General_CP1_CI_AS
    db-collation: 'SQL_Latin1_General_CP1_CI_AS'

    # Any custom install arguments you wish to use. These must be in the format of
    # "/ARG=VAL". An argument replaces the one that the action sets with the same
    # name, for example "/FEATURES=SQLEngine,FullText". Set the SA password with
    # sa-password, not with /SAPWD.
    install-arguments: ''

    # Wait for the database to respond successfully to queries before completing the
    # action. The action tries to log in up to 6 times, with waits of 1, 2, 4, 8 and
    # 16 seconds between the attempts. The check uses sqlcmd. If the database is not
    # ready, or sqlcmd cannot run, for example because it is not on the PATH, the
    # action warns and continues. If setup asked for a reboot (exit code 3010), the
    # action fails instead.
    # Default: true
    wait-for-ready: true

    # Attempt to install latest cumulative updates during the installation process
    # (not available for all versions).
    # Default: false
    install-updates: false
```
<!-- end usage -->

## Outputs

<!-- start outputs -->
| Output | Description |
| --- | --- |
| `sa-password` | The SA password, this will be the same as the input, but can be useful when relying on the default value. |
| `instance-name` | The instance name for the SQL Server. |
<!-- end outputs -->

## SA password

The default `sa-password`, `yourStrong(!)Password`, is public. The action
installs SQL Server with TCP/IP enabled (`/TCPENABLED=1`) and with SQL Server
authentication (`/SECURITYMODE=SQL`). Anyone who can connect to the runner on
the SQL Server port (1433 by default) can then log in as `sa` with the default
password.

If you use a self-hosted runner that other machines can reach, store your own
password in a secret and pass it to `sa-password`:

```yaml
- name: Install SQL Server
  uses: tediousjs/setup-sqlserver@v4
  with:
    sa-password: ${{ secrets.SQL_SA_PASSWORD }}
```

The action masks the password in its logs and in the later steps of the job.
GitHub prints the step inputs before the action starts, so a password that
doesn't come from a secret still shows in that step header. GitHub also leaves
out job outputs that contain a masked value, so read the `sa-password` output
from the step, not from a job output.

## Versioning

The `v4` tag moves to each new 4.x release, so a workflow that uses
`tediousjs/setup-sqlserver@v4` gets fixes and new features automatically.

To stay on one release, use its full version tag in place of `v4`. Releases
after 4.1.7 are [immutable][immutable-releases]: GitHub doesn't allow their tags
to move to another commit. You can check a release with the
[GitHub CLI](https://cli.github.com/):

```sh
gh release verify <tag> --repo tediousjs/setup-sqlserver
```

The tags of 4.1.7 and older releases don't have this protection. To pin one of
those, use the full commit SHA.

[immutable-releases]: https://docs.github.com/en/code-security/concepts/supply-chain-security/immutable-releases

## Advanced

### Install arguments

Use `install-arguments` to pass more arguments to SQL Server setup. For the full
list, see [Install SQL Server from the command prompt](https://learn.microsoft.com/en-us/sql/database-engine/install-windows/install-sql-server-from-the-command-prompt).
An argument replaces the one that the action sets with the same name. For
example, this installs full-text search with the database engine:

```yaml
- uses: tediousjs/setup-sqlserver@v4
  with:
    install-arguments: |
      /FEATURES=SQLEngine,FullText
```

The action sets, among others, `/FEATURES=SQLEngine`,
`/INSTANCENAME=MSSQLSERVER`, and `/SQLSYSADMINACCOUNTS` with the Administrators
group. A new value replaces the whole old value, so keep `SQLEngine` in
`/FEATURES`. The arguments of the action also override the settings in a
`/CONFIGURATIONFILE`.

Setup gets each argument exactly as you write it, so put a value that contains
spaces in double quotes. The action doesn't accept `/SAPWD` here. Use the
`sa-password` input, which the action also masks in the log.

To install a named instance, set `/INSTANCENAME`. The `instance-name` output and
the readiness check then use that name. A named instance listens on a TCP port
that SQL Server chooses. To connect to it by name over
TCP, for example as `localhost\SQL2022`, also start the SQL Server Browser
service:

```yaml
- uses: tediousjs/setup-sqlserver@v4
  with:
    install-arguments: |
      /INSTANCENAME=SQL2022
      /BROWSERSVCSTARTUPTYPE=Automatic
```

### Cumulative updates

When `install-updates: true` is set for a version with a configured update URL,
the action downloads the update before starting SQL Server setup. Download-page
requests are tried up to three times on network errors, timeouts, or non-2xx
responses (including 403 and 404), with 5- and 10-second delays before retries.
If the update still can't be downloaded, the action logs a warning with the
reason and installs SQL Server without updates. Update URLs are configured for
SQL Server 2016 and later, including 2025 (and so the default, `'latest'`);
older versions skip updates.

Without an update from the action, SQL Server setup doesn't look for updates
itself, because the action passes `/UPDATEENABLED=0`. To let setup search
Microsoft Update, or use the update settings in a `/CONFIGURATIONFILE`, set
`/UPDATEENABLED=1` in `install-arguments`. To install updates from your own
folder, set `/UPDATESOURCE` to its path.

### Proxies

When the runner's proxy settings (`HTTPS_PROXY` and `NO_PROXY`) apply to the
download page of a cumulative update, the action fetches the page through the
proxy. It uses the same HTTP client as its downloads, and it writes a message
about the proxy to the log. Otherwise, the action fetches the page directly with
Node's built-in `fetch`, because Microsoft has refused many more requests from
that HTTP client than from `fetch`. If the action can't fetch the page through
the proxy, set `NO_PROXY` on the setup-sqlserver step to fetch the page
directly:

```yaml
- uses: tediousjs/setup-sqlserver@v4
  with:
    install-updates: true
  env:
    NO_PROXY: www.microsoft.com
```

Only the download pages are on `www.microsoft.com`, so this doesn't change how
the action downloads the installers and updates.

The `NO_PROXY` of the step replaces the runner's value for that step only. So
add any other hosts from the runner's list that the step needs. Set it on the
step, not on the job, so that the other steps keep the runner's value. Each
entry also matches its subdomains, so `microsoft.com` or `.microsoft.com` also
sends the installer and update downloads directly. A `*.` wildcard doesn't
work.

### Caching

Downloaded SQL Server installers, cumulative updates, and ODBC and Native
Client installers are stored in the runner's tool cache and reused by later
runs on the same runner for the same version. GitHub-hosted runners start every
job with a fresh tool cache, so this mainly benefits self-hosted runners whose
tool cache persists between jobs. A cached cumulative update is reused until it
is removed, so delete the `sqlupdate` directory from the runner's tool cache to
pick up a newer update.

For SQL Server 2025, the action downloads the installation media using
Microsoft's SSEI bootstrapper and caches the extracted installer.

The action reuses a cached file only while its own URL for that file stays the
same. When a new version of the action uses a different URL, it downloads the
file from there and ignores the old one. The URL for cumulative updates doesn't
change when Microsoft releases a new update. The name of each cache directory
contains a hash of the URL, for example `sqlserver/2022.0.0-u1a2b3c4d`.

The action never deletes old directories, so delete them if the runner needs the
disk space. Directories without a hash, for example `sqlserver/2022.0.0`, are
from earlier versions of the action. If you delete a directory that the action
still needs, the next run downloads the file again.

### Reboot requests

If SQL Server setup succeeds but asks for a reboot (exit code 3010), the action
logs a warning and carries on without rebooting. With `wait-for-ready` enabled,
the action then fails if the instance doesn't respond to queries, or if
`sqlcmd` can't run to check it. After a normal install, the action only warns
in both cases.

The ODBC and Native Client installers can also ask for a reboot. The action then
logs a warning and carries on, and it never lets them restart the runner. SQL
Server setup runs next, and it can fail while a reboot is pending. If it does,
restart the runner before you run the job again.

### Disks with large sectors

SQL Server can't start from a volume whose physical sector size is over 4 KB.
Some GitHub-hosted `windows-2022` runners have a C: drive that reports 8 KB
sectors, so SQL Server setup fails there with its default directories. Before
setup, the action reads the sector size of the Program Files volume with
`fsutil fsinfo sectorinfo`. If it is over 4 KB, and the volume of the runner's
temporary directory (D: on GitHub-hosted runners) reports 4 KB or less, the
action installs the instance in `D:\Microsoft SQL Server` and logs a warning.
The system databases, user databases, logs and backups then go to
`D:\Microsoft SQL Server\MSSQLnn.<instance name>\MSSQL\`, so use
`SERVERPROPERTY('InstanceDefaultDataPath')` rather than a fixed path to find
them. If no such volume exists, the action logs a warning and runs setup with
the default directories.

To choose the directories yourself, set `/INSTANCEDIR` and `/INSTALLSQLDATADIR`
in `install-arguments`. If either one is set, the action doesn't change the
directories. Both must be on a volume with sectors of 4 KB or less.

## License

[MIT](./LICENSE.md)
