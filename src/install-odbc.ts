import * as core from '@actions/core';
import { MsiInstaller, type Urls } from './installers/index.ts';

interface OdbcDriver {
    /** The driver version that the URLs install. Each URL stays on one version. */
    build: string;
    urls: Urls;
}

// If you change a build, also change the `odbc-version` description in `action.yml`.
// https://learn.microsoft.com/en-us/sql/connect/odbc/windows/release-notes-odbc-sql-server-windows
const VERSIONS = new Map<string, OdbcDriver>([
    ['18', {
        build: '18.7.1.1',
        urls: {
            x64: 'https://go.microsoft.com/fwlink/?linkid=2378279',
            x86: 'https://go.microsoft.com/fwlink/?linkid=2378646',
        },
    }],
    ['17', {
        build: '17.12.1.1',
        urls: {
            x64: 'https://go.microsoft.com/fwlink/?linkid=2388792',
            x86: 'https://go.microsoft.com/fwlink/?linkid=2388986',
        },
    }],
]);

export default async function installOdbc(version: string) {
    if (!VERSIONS.has(version)) {
        throw new TypeError(`Invalid ODBC version supplied ${version}. Must be one of ${Array.from(VERSIONS.keys()).join(', ')}.`);
    }
    const { build, urls } = VERSIONS.get(version)!;
    core.info(`Installing ODBC driver ${build}`);
    const installer = new MsiInstaller({
        name: 'msodbcsql',
        urls,
        version,
        extraArgs: [
            'IACCEPTMSODBCSQLLICENSETERMS=YES',
        ],
    });
    return installer.install();
}

