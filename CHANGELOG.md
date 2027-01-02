# Changelog

## [4.2.1](https://github.com/tediousjs/setup-sqlserver/compare/v4.2.0...v4.2.1) (2027-01-02)

### Bug Fixes

* compare Windows build numbers in the OS check ([d505726](https://github.com/tediousjs/setup-sqlserver/commit/d505726caa802c3e81e9d2046896edef46a5e4ba))
* stop early on ARM64 for versions that can't be installed there ([d3a05af](https://github.com/tediousjs/setup-sqlserver/commit/d3a05af4eac30c839ed4f58a37a006860fa234b1))

### Performance Improvements

* look up the Windows version only when a check needs it ([d3de5dc](https://github.com/tediousjs/setup-sqlserver/commit/d3de5dc6755cab48541191d24a80ae7e962b3cad))

## [4.2.0](https://github.com/tediousjs/setup-sqlserver/compare/v4.1.9...v4.2.0) (2026-12-31)

### Features

* let install-arguments replace the action's setup arguments ([98dfd3b](https://github.com/tediousjs/setup-sqlserver/commit/98dfd3b78c5b90d6d236ada4b7ab03c73ac66d1d))
* support named instances ([96fa578](https://github.com/tediousjs/setup-sqlserver/commit/96fa578906b8125147793c4d1093d5ce950c7d53))

### Bug Fixes

* don't let setup install updates that the action didn't choose ([0eb60a3](https://github.com/tediousjs/setup-sqlserver/commit/0eb60a3504e19143d0e626aad2f86d4c2c617866))
* find the Administrators group on Windows in any language ([9f38172](https://github.com/tediousjs/setup-sqlserver/commit/9f381729d4d5d6907bf82d4d330b7c42c287c756))

## [4.1.9](https://github.com/tediousjs/setup-sqlserver/compare/v4.1.8...v4.1.9) (2026-12-30)

### Bug Fixes

* log in with every SA password in the readiness check ([30d1a69](https://github.com/tediousjs/setup-sqlserver/commit/30d1a695c63f899c01770cd93adb6a78755b00bd))

## [4.1.8](https://github.com/tediousjs/setup-sqlserver/compare/v4.1.7...v4.1.8) (2026-12-30)

### Bug Fixes

* don't fail or restart when a driver installer asks for a reboot ([c8cafa2](https://github.com/tediousjs/setup-sqlserver/commit/c8cafa2923ce03967a574e1fc4c5ba079a3afaac))
* install the current ODBC driver builds ([2d3e642](https://github.com/tediousjs/setup-sqlserver/commit/2d3e6422c8f956ca1c156913c17f0c5c0a6b2e0c))
* print the log when a driver installer fails ([5f1c40d](https://github.com/tediousjs/setup-sqlserver/commit/5f1c40d22e911395009e7bb2752efea4a6cc5b13))

## [4.1.7](https://github.com/tediousjs/setup-sqlserver/compare/v4.1.6...v4.1.7) (2026-12-30)

### Bug Fixes

* don't reuse a cached download from another URL ([dea79e0](https://github.com/tediousjs/setup-sqlserver/commit/dea79e00995716fb8b1a12bc4861189735cc3c8f))

## [4.1.6](https://github.com/tediousjs/setup-sqlserver/compare/v4.1.5...v4.1.6) (2026-12-30)

### Bug Fixes

* add an icon and colour for the GitHub Marketplace ([57dbd32](https://github.com/tediousjs/setup-sqlserver/commit/57dbd32608adadb0c706daa7d56fe8e2381bf6dc))
* fetch the cumulative update page through the runner's proxy ([7da2f1b](https://github.com/tediousjs/setup-sqlserver/commit/7da2f1b64952ff4e47ee50aaebc11ffb5cf7b308))

## [4.1.5](https://github.com/tediousjs/setup-sqlserver/compare/v4.1.4...v4.1.5) (2026-11-21)

### Bug Fixes

* find the setup and error logs when Program Files isn't on C: ([dcea0eb](https://github.com/tediousjs/setup-sqlserver/commit/dcea0eb541142a83a10881873af940c0c85963ed))
* print the Detail.txt of the most recent setup run ([191fe2d](https://github.com/tediousjs/setup-sqlserver/commit/191fe2d612da95ffa8c4fd58208671a068e21b01))

## [4.1.4](https://github.com/tediousjs/setup-sqlserver/compare/v4.1.3...v4.1.4) (2026-11-21)

### Bug Fixes

* count the readiness check attempts correctly ([27229ec](https://github.com/tediousjs/setup-sqlserver/commit/27229ec9a5a4f274a33be738e2ba6f8773ec72b8))
* skip the readiness check when sqlcmd can't run ([5ebca34](https://github.com/tediousjs/setup-sqlserver/commit/5ebca344602f6f7886c7f45664917f2beae53d91))

## [4.1.3](https://github.com/tediousjs/setup-sqlserver/compare/v4.1.2...v4.1.3) (2026-11-21)

### Bug Fixes

* mask the SA password in the action logs ([883ab8c](https://github.com/tediousjs/setup-sqlserver/commit/883ab8cab95f5bb3d988ac7928038223d13e1826))
* pass sa-password and db-collation to SQL Server setup unchanged ([19bd666](https://github.com/tediousjs/setup-sqlserver/commit/19bd6666f45a6e70e97ae6a1aaa5a45515b71690))
* reject an sa-password or db-collation that contains a double quote ([0b08c57](https://github.com/tediousjs/setup-sqlserver/commit/0b08c57cfa2415d96cc333304d1645fe525cee9c))

## [4.1.2](https://github.com/tediousjs/setup-sqlserver/compare/v4.1.1...v4.1.2) (2026-11-21)

### Bug Fixes

* install SQL Server on another volume when C: has large sectors ([aa89b69](https://github.com/tediousjs/setup-sqlserver/commit/aa89b6953dfeb572fe07874485b936325eaad782))

## [4.1.1](https://github.com/tediousjs/setup-sqlserver/compare/v4.1.0...v4.1.1) (2026-10-13)

### Bug Fixes

* output the SQL Server error logs when installation fails ([6ea60ac](https://github.com/tediousjs/setup-sqlserver/commit/6ea60ace825d8f1ebdd881fb87f74d1a0e52bb2e))

## [4.1.0](https://github.com/tediousjs/setup-sqlserver/compare/v4.0.4...v4.1.0) (2026-10-12)

### Features

* install cumulative updates for SQL Server 2025 ([cfe7900](https://github.com/tediousjs/setup-sqlserver/commit/cfe79005aa769c3811d2ae36a329aba84609bcbd))

### Bug Fixes

* treat SQL Server setup exit code 3010 as success ([a8ecd34](https://github.com/tediousjs/setup-sqlserver/commit/a8ecd344b816e6313d653dbce940480ebdc7ec2d))

## [4.0.4](https://github.com/tediousjs/setup-sqlserver/compare/v4.0.3...v4.0.4) (2026-10-12)

### Bug Fixes

* clarify cumulative update resolution errors ([5a560ed](https://github.com/tediousjs/setup-sqlserver/commit/5a560edf5e4e231d775a93d13b19f71de09e792f))
* fail clearly when installer extraction produces no setup.exe ([36034c1](https://github.com/tediousjs/setup-sqlserver/commit/36034c1b3a4dc9c4ef5455ca113f327454300e65))
* mention skip-os-check when the runner OS is unsupported ([1683d33](https://github.com/tediousjs/setup-sqlserver/commit/1683d337553ed8bb742c2238226bc33a3cba68d5))
* reuse cached ODBC and Native Client installers ([2de5cde](https://github.com/tediousjs/setup-sqlserver/commit/2de5cdec7697640b97f0e2c28a23b3c0483422e6))
* reuse cached SQL Server installers and updates ([5af8436](https://github.com/tediousjs/setup-sqlserver/commit/5af8436ef696c59e717c10ab4bfe6ecbfd286782))

## [4.0.3](https://github.com/tediousjs/setup-sqlserver/compare/v4.0.2...v4.0.3) (2026-10-09)

### Bug Fixes

* harden SQL Server 2025 installer downloads ([2ab5f68](https://github.com/tediousjs/setup-sqlserver/commit/2ab5f68399b5a98ea8295c47c41c0273be536696))
* isolate box extraction and quote installer paths ([0b1a8dd](https://github.com/tediousjs/setup-sqlserver/commit/0b1a8dda99ea07c9bd765c55340b8dca991ba2b9))

## [4.0.2](https://github.com/tediousjs/setup-sqlserver/compare/v4.0.1...v4.0.2) (2026-10-09)

### Bug Fixes

* resolve cumulative update links from Microsoft download pages ([de2365c](https://github.com/tediousjs/setup-sqlserver/commit/de2365c1f2a79da1468fd184c86f6ef0258c87f4)), closes [tediousjs/tedious#1807](https://github.com/tediousjs/tedious/issues/1807)

## [4.0.1](https://github.com/tediousjs/setup-sqlserver/compare/v4.0.0...v4.0.1) (2026-07-19)

### Bug Fixes

* fetch cumulative update pages with native fetch to avoid 403s ([25dfb56](https://github.com/tediousjs/setup-sqlserver/commit/25dfb5665fda0024742c3360d34f51848ba3ef15))

## [4.0.0](https://github.com/tediousjs/setup-sqlserver/compare/v3.1.1...v4.0.0) (2026-05-05)

### ⚠ BREAKING CHANGES

* The action is now an ESM module and targets Node 24.
Consumers pinning the action via commit SHA will need to re-pin; consumers
using `@v3` or later will continue to work unchanged. Local development now
requires Node 24+ (previously Node 20+).

Co-authored-by: Copilot <223556219+Copilot@users.noreply.github.com>

### Features

* rewrite as an ESM module ([ae013a7](https://github.com/tediousjs/setup-sqlserver/commit/ae013a7bbca90a4a31840bcc1e086595681f227f))

## [3.1.1](https://github.com/tediousjs/setup-sqlserver/compare/v3.1.0...v3.1.1) (2026-04-14)

### Bug Fixes

* add login timeout to sqlcmd in waitForDatabase ([b18a49f](https://github.com/tediousjs/setup-sqlserver/commit/b18a49f37609e1d8aac5cdc0aa1ffdbcf71d2e9c))

## [3.1.0](https://github.com/tediousjs/setup-sqlserver/compare/v3.0.0...v3.1.0) (2026-04-14)

### Features

* add SQL Server 2025 support ([d857b36](https://github.com/tediousjs/setup-sqlserver/commit/d857b36b09bade18300c7b53d8ede42cdcb7dad2))

## [3.0.0](https://github.com/tediousjs/setup-sqlserver/compare/v2.2.0...v3.0.0) (2025-09-30)

### ⚠ BREAKING CHANGES

* Upgrade the action runtime to node24.

### Features

* update action to use node24 ([118c752](https://github.com/tediousjs/setup-sqlserver/commit/118c7523a928f7b82764cb7d9bf52af91d6d8437))

### Bug Fixes

* use `node:` prefixed imports ([28f08b4](https://github.com/tediousjs/setup-sqlserver/commit/28f08b4a3d8fd86bd98713fcc7fcfa3e90c760c7))

## [2.2.0](https://github.com/tediousjs/setup-sqlserver/compare/v2.1.1...v2.2.0) (2024-12-04)

### Features

* use github core platform helper instead of node:os ([c760fe0](https://github.com/tediousjs/setup-sqlserver/commit/c760fe037f85d2d6373c1570af984f14197d88bd))

## [2.1.1](https://github.com/tediousjs/setup-sqlserver/compare/v2.1.0...v2.1.1) (2024-09-16)

### Bug Fixes

* improve logging around failed cumulative updates ([4657282](https://github.com/tediousjs/setup-sqlserver/commit/4657282e03d8bd126d6086f161c6b0c755863874))

## [2.1.0](https://github.com/tediousjs/setup-sqlserver/compare/v2.0.0...v2.1.0) (2024-08-09)

### Features

* add cumulative update installation for supported versions ([b2c3216](https://github.com/tediousjs/setup-sqlserver/commit/b2c3216f680d22ac0b4ed16ad0bfc8490c242f10))

## [2.0.0](https://github.com/tediousjs/setup-sqlserver/compare/v1.3.0...v2.0.0) (2024-06-18)

### ⚠ BREAKING CHANGES

* The runtime is now upgraded to Node20 from Node16
* upgrade runtime to node20

### Features

* upgrade node runtime to Node20 ([1b7e069](https://github.com/tediousjs/setup-sqlserver/commit/1b7e069a3302a0189bb331edd9d81453bde559b6))
* upgrade runtime to node20 ([5f58c26](https://github.com/tediousjs/setup-sqlserver/commit/5f58c26a35ad10819b50221626de208baed965bd))

# [1.3.0](https://github.com/tediousjs/setup-sqlserver/compare/v1.2.0...v1.3.0) (2023-09-12)


### Features

* add ODBC installer ([e9706fb](https://github.com/tediousjs/setup-sqlserver/commit/e9706fba39fcf59f26264959fcbdfb11c2261393))

# [1.2.0](https://github.com/tediousjs/setup-sqlserver/compare/v1.1.0...v1.2.0) (2023-09-12)


### Features

* output details files if install fails ([f27f339](https://github.com/tediousjs/setup-sqlserver/commit/f27f33949f28ef7aae4663f101c27c8d2416ca90))

# [1.1.0](https://github.com/tediousjs/setup-sqlserver/compare/v1.0.1...v1.1.0) (2023-09-04)


### Features

* add SQL Native Client 11.0 installer ([dd970c4](https://github.com/tediousjs/setup-sqlserver/commit/dd970c461fc23fa874b4c5d3291de36d8d045ac4))

## [1.0.1](https://github.com/tediousjs/setup-sqlserver/compare/v1.0.0...v1.0.1) (2023-09-04)


### Bug Fixes

* dont look for summary files if install not attempted ([382ee7d](https://github.com/tediousjs/setup-sqlserver/commit/382ee7d928e8a9fa951b4dc96e243e6a086b1cea))
* make sure default version of sqlserver-version is used ([750f270](https://github.com/tediousjs/setup-sqlserver/commit/750f270d23c20a4854d983dfaa40af028264dca7))

## 1.0.0 (2023-09-03)

### Features

* initial release
