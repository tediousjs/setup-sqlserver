import { win32 } from 'node:path';
import { describe, it, beforeEach, afterEach, mock } from 'node:test';
import assert from 'node:assert/strict';
import type { OsVersion } from '../src/utils.ts';
import type { VersionConfig } from '../src/versions.ts';

const core = {
    info: mock.fn(),
    debug: mock.fn(),
    notice: mock.fn(),
    warning: mock.fn(),
    setOutput: mock.fn(),
    startGroup: mock.fn(),
    endGroup: mock.fn(),
    group: mock.fn(async (_msg: string, cb: () => unknown) => cb()),
    isDebug: mock.fn(() => false),
    platform: { platform: 'win32' as string, arch: 'x64' as string },
};
const exec = { exec: mock.fn(async () => 0) };
const tc = { find: mock.fn(() => '') };
const readFile = mock.fn(async () => Buffer.from(''));

const installNativeClient = mock.fn(async () => {});
const installOdbc = mock.fn(async () => {});

const VERSIONS = new Map<string, VersionConfig>();

const serverOs = (year: number): OsVersion => ({ name: `Microsoft Windows Server ${year} Datacenter`, serverVersion: year });

const utils = {
    gatherInputs: mock.fn(),
    getOsVersion: mock.fn(async () => serverOs(2022) as OsVersion | null),
    gatherSummaryFiles: mock.fn(async () => [] as string[]),
    gatherErrorLogs: mock.fn(async () => [] as string[]),
    downloadExeInstaller: mock.fn(async () => 'C:\\tmp\\exe\\setup.exe'),
    downloadBoxInstaller: mock.fn(async () => 'C:\\tmp\\box\\setup.exe'),
    downloadSseiInstaller: mock.fn(async () => 'C:\\tmp\\ssei\\setup.exe'),
    downloadUpdateInstaller: mock.fn(async () => 'C:\\tmp\\exe\\sqlupdate.exe'),
    findAdministratorsGroup: mock.fn(async () => 'VORDEFINIERT\\Administratoren'),
    findInstanceDirArgs: mock.fn(async () => [] as string[]),
    waitForDatabase: mock.fn(async () => ({ status: 'ready', attempts: 1 })),
    downloadTool: mock.fn(async () => ''),
};

mock.module('@actions/core', { namedExports: core });
mock.module('@actions/exec', { namedExports: exec });
mock.module('@actions/tool-cache', { namedExports: tc });
mock.module('node:fs/promises', { namedExports: { readFile } });
mock.module('node:path', { namedExports: { ...win32 }, defaultExport: win32 });
mock.module('../src/versions.ts', { namedExports: { VERSIONS } });
mock.module('../src/utils.ts', { namedExports: utils });
mock.module('../src/install-native-client.ts', { defaultExport: installNativeClient });
mock.module('../src/install-odbc.ts', { defaultExport: installOdbc });

const { default: install } = await import('../src/install.ts');
const { toCacheVersion } = await import('../src/tool-cache.ts');

type Inputs = ReturnType<typeof utils.gatherInputs>;

const defaultInputs = (overrides: Partial<Inputs> = {}): Inputs => ({
    version: 'box',
    password: 'secret password',
    collation: 'SQL_Latin1_General_CP1_CI_AS',
    installArgs: [],
    wait: true,
    skipOsCheck: false,
    nativeClientVersion: '',
    odbcVersion: '',
    installUpdates: false,
    ...overrides,
} as Inputs);

function resetAllMocks() {
    const fns = [
        core.info, core.debug, core.notice, core.warning, core.setOutput,
        core.startGroup, core.endGroup, core.group, core.isDebug,
        exec.exec, tc.find, readFile,
        installNativeClient, installOdbc,
        utils.gatherInputs, utils.getOsVersion, utils.gatherSummaryFiles, utils.gatherErrorLogs,
        utils.downloadExeInstaller, utils.downloadBoxInstaller,
        utils.downloadSseiInstaller, utils.downloadUpdateInstaller, utils.findAdministratorsGroup, utils.findInstanceDirArgs,
        utils.waitForDatabase, utils.downloadTool,
    ];
    for (const fn of fns) {
        fn.mock.resetCalls();
    }
}

describe('install', () => {
    const processor = process.env.PROCESSOR_IDENTIFIER;
    beforeEach(() => {
        resetAllMocks();
        process.env.PROCESSOR_IDENTIFIER = 'Intel64 Family 6 Model 207 Stepping 2, GenuineIntel';
        core.isDebug.mock.mockImplementation(() => false);
        core.group.mock.mockImplementation(async (_msg: string, cb: () => unknown) => cb());
        core.platform.platform = 'win32';
        core.platform.arch = 'x64';
        exec.exec.mock.mockImplementation(async () => 0);
        tc.find.mock.mockImplementation(() => '');
        readFile.mock.mockImplementation(async () => Buffer.from(''));
        utils.gatherInputs.mock.mockImplementation(() => defaultInputs());
        utils.getOsVersion.mock.mockImplementation(async () => serverOs(2022));
        utils.gatherSummaryFiles.mock.mockImplementation(async () => []);
        utils.gatherErrorLogs.mock.mockImplementation(async () => []);
        utils.downloadExeInstaller.mock.mockImplementation(async () => 'C:\\tmp\\exe\\setup.exe');
        utils.downloadBoxInstaller.mock.mockImplementation(async () => 'C:\\tmp\\box\\setup.exe');
        utils.downloadSseiInstaller.mock.mockImplementation(async () => 'C:\\tmp\\ssei\\setup.exe');
        utils.downloadUpdateInstaller.mock.mockImplementation(async () => 'C:\\tmp\\exe\\sqlupdate.exe');
        utils.findInstanceDirArgs.mock.mockImplementation(async () => []);
        utils.waitForDatabase.mock.mockImplementation(async () => ({ status: 'ready', attempts: 1 }));

        VERSIONS.clear();
        VERSIONS.set('box', {
            version: '2022',
            exeUrl: 'https://example.com/installer.exe',
            boxUrl: 'https://example.com/installer.box',
            updateUrl: 'https://example.com/update.html',
        });
        VERSIONS.set('exe', {
            version: '2019',
            exeUrl: 'https://example.com/setup.exe',
            updateUrl: 'https://example.com/update.exe',
        });
        VERSIONS.set('ssei', {
            version: '2025',
            sseiUrl: 'https://example.com/ssei.exe',
            updateUrl: 'https://example.com/update.html',
        });
        VERSIONS.set('maxOs', {
            version: '2017',
            exeUrl: 'https://example.com/setup.exe',
            osSupport: { max: 2019 },
        });
        VERSIONS.set('minOs', {
            version: '2017',
            exeUrl: 'https://example.com/setup.exe',
            osSupport: { min: 2022 },
        });
        VERSIONS.set('minMaxOs', {
            version: '2017',
            exeUrl: 'https://example.com/setup.exe',
            osSupport: { min: 2019, max: 2022 },
        });
    });
    afterEach(() => {
        if (processor === undefined) {
            delete process.env.PROCESSOR_IDENTIFIER;
        } else {
            process.env.PROCESSOR_IDENTIFIER = processor;
        }
    });

    it('fails if bad os', async () => {
        core.platform.platform = 'linux';
        await assert.rejects(() => install(), {
            message: 'setup-sqlserver only supports Windows runners, got: linux',
        });
    });
    describe('on an ARM64 runner', () => {
        beforeEach(() => {
            core.platform.arch = 'arm64';
            VERSIONS.set('ssei', { ...VERSIONS.get('ssei')!, installsOnArm64: true });
        });
        it('fails before it installs anything for a version that does not install there', async () => {
            utils.gatherInputs.mock.mockImplementation(() => defaultInputs({ version: 'exe', nativeClientVersion: '11', odbcVersion: '18' }));
            await assert.rejects(() => install(), {
                message: 'SQL Server exe can\'t be installed on an ARM64 machine. Please use a runner on an x64 machine. Alternatively, set skip-os-check to attempt the installation anyway.',
            });
            for (const fn of [installNativeClient, installOdbc, utils.downloadExeInstaller, exec.exec]) {
                assert.equal(fn.mock.callCount(), 0);
            }
        });
        it('fails for a version that does not install there on an x64 runner that Windows emulates', async () => {
            core.platform.arch = 'x64';
            process.env.PROCESSOR_IDENTIFIER = 'ARMv8 (64-bit) Family 8 Model D49 Revision   0, MICROSOFT CORPORATION';
            utils.gatherInputs.mock.mockImplementation(() => defaultInputs({ version: 'exe' }));
            await assert.rejects(() => install(), { message: /^SQL Server exe can't be installed on an ARM64 machine\./ });
            assert.equal(exec.exec.mock.callCount(), 0);
        });
        it('attempts a version that does not install there when the OS checks are skipped', async () => {
            utils.gatherInputs.mock.mockImplementation(() => defaultInputs({ version: 'exe', skipOsCheck: true }));
            await install();
            assert.equal(exec.exec.mock.calls[0].arguments[0], '"C:\\tmp\\exe\\setup.exe"');
            assert.equal(core.notice.mock.callCount(), 0);
        });
        it('gives only the os support error for a version that Windows 11 is too new for', async () => {
            utils.getOsVersion.mock.mockImplementation(async () => ({ name: 'Microsoft Windows 11 Pro', serverVersion: 2025 }));
            utils.gatherInputs.mock.mockImplementation(() => defaultInputs({ version: 'maxOs' }));
            await assert.rejects(() => install(), {
                message: 'Microsoft Windows 11 Pro is not supported for SQL Server maxOs. Please use windows-2019. Alternatively, set skip-os-check to attempt the installation anyway.',
            });
            assert.equal(core.notice.mock.callCount(), 0);
        });
        it('fails for a version with an os limit if no os version found', async () => {
            utils.getOsVersion.mock.mockImplementation(async () => null);
            utils.gatherInputs.mock.mockImplementation(() => defaultInputs({ version: 'maxOs' }));
            await assert.rejects(() => install(), { message: /^SQL Server maxOs can't be installed on an ARM64 machine\./ });
        });
        it('installs a version that installs there and says that Microsoft does not support it', async () => {
            utils.gatherInputs.mock.mockImplementation(() => defaultInputs({ version: 'ssei' }));
            await install();
            assert.equal(exec.exec.mock.calls[0].arguments[0], '"C:\\tmp\\ssei\\setup.exe"');
            assert.deepEqual(core.notice.mock.calls.map((c) => c.arguments[0]), ['Microsoft doesn\'t support SQL Server on ARM64, continuing tentatively with SQL Server ssei']);
        });
    });
    it('installs a version that does not install on ARM64 if the processor is unknown', async () => {
        delete process.env.PROCESSOR_IDENTIFIER;
        utils.gatherInputs.mock.mockImplementation(() => defaultInputs({ version: 'exe' }));
        await install();
        assert.equal(exec.exec.mock.callCount(), 1);
    });
    it('installs a version that does not install on ARM64 on an x64 runner', async () => {
        utils.gatherInputs.mock.mockImplementation(() => defaultInputs({ version: 'exe' }));
        await install();
        assert.equal(exec.exec.mock.callCount(), 1);
        assert.equal(core.notice.mock.callCount(), 0);
    });
    it('fails if bad sql version', async () => {
        utils.gatherInputs.mock.mockImplementation(() => defaultInputs({ version: 'missing' }));
        await assert.rejects(() => install(), {
            message: 'Unsupported SQL Version, supported versions are box, exe, ssei, maxOs, minOs, minMaxOs, got: missing',
        });
    });
    it('runs a box install', async () => {
        await install();
        const call = exec.exec.mock.calls[0];
        assert.equal(call.arguments[0], '"C:\\tmp\\box\\setup.exe"');
        assert.deepEqual(call.arguments[2], { windowsVerbatimArguments: true, ignoreReturnCode: true });
    });
    for (const [version, setupPath] of [
        ['ssei', 'C:\\tmp\\ssei\\setup.exe'],
        ['box', 'C:\\tmp\\box\\setup.exe'],
        ['exe', 'C:\\tmp\\exe\\setup.exe'],
    ] as const) {
        it(`passes the full argument list to setup for a ${version} install`, async () => {
            VERSIONS.set(version, { ...VERSIONS.get(version)!, installArgs: ['/ENABLERANU=1'] });
            utils.gatherInputs.mock.mockImplementation(() => defaultInputs({
                version,
                password: 'An0ther-Passw0rd',
                collation: 'Latin1_General_100_CS_AS_SC_UTF8',
                installArgs: ['/SQLTEMPDBFILECOUNT=4'],
                installUpdates: true,
            }));
            utils.downloadUpdateInstaller.mock.mockImplementation(async () => 'C:\\tmp\\update\\sqlupdate.exe');
            await install();
            assert.equal(exec.exec.mock.callCount(), 1);
            assert.deepEqual(exec.exec.mock.calls[0].arguments, [
                `"${setupPath}"`,
                [
                    '/q',
                    '/ACTION=Install',
                    '/FEATURES=SQLEngine',
                    '/INSTANCENAME=MSSQLSERVER',
                    '/SQLSYSADMINACCOUNTS="VORDEFINIERT\\Administratoren"',
                    '/TCPENABLED=1',
                    '/NPENABLED=0',
                    '/SQLCOLLATION="Latin1_General_100_CS_AS_SC_UTF8"',
                    '/SECURITYMODE=SQL',
                    '/SAPWD="An0ther-Passw0rd"',
                    '/IACCEPTSQLSERVERLICENSETERMS',
                    '/ENABLERANU=1',
                    '/UPDATEENABLED=1',
                    '/UpdateSource="C:\\tmp\\update"',
                    '/SQLTEMPDBFILECOUNT=4',
                ],
                { windowsVerbatimArguments: true, ignoreReturnCode: true },
            ]);
        });
    }
    it('passes the instance directory arguments before the version and user arguments', async () => {
        VERSIONS.set('box', { ...VERSIONS.get('box')!, installArgs: ['/ENABLERANU=1'] });
        utils.gatherInputs.mock.mockImplementation(() => defaultInputs({ installArgs: ['/SQLTEMPDBFILECOUNT=4'] }));
        utils.findInstanceDirArgs.mock.mockImplementation(async () => [
            '/INSTANCEDIR="D:\\Microsoft SQL Server"',
            '/INSTALLSQLDATADIR="D:\\Microsoft SQL Server"',
        ]);
        await install();
        assert.equal(utils.findInstanceDirArgs.mock.callCount(), 1);
        assert.deepEqual(utils.findInstanceDirArgs.mock.calls[0].arguments, [['SQLTEMPDBFILECOUNT']]);
        assert.deepEqual(exec.exec.mock.calls[0].arguments[1].slice(-6), [
            '/IACCEPTSQLSERVERLICENSETERMS',
            '/INSTANCEDIR="D:\\Microsoft SQL Server"',
            '/INSTALLSQLDATADIR="D:\\Microsoft SQL Server"',
            '/ENABLERANU=1',
            '/UPDATEENABLED=0',
            '/SQLTEMPDBFILECOUNT=4',
        ]);
    });
    it('replaces the default arguments with those in install-arguments', async () => {
        utils.gatherInputs.mock.mockImplementation(() => defaultInputs({
            installArgs: ['/FEATURES=SQLEngine,FullText /TCPENABLED=0 /INSTANCEDIR="D:\\SQL Server"'],
        }));
        await install();
        const args = exec.exec.mock.calls[0].arguments[1] as string[];
        assert.deepEqual(args.filter((arg) => /^\/(FEATURES|TCPENABLED)=/.test(arg)), ['/FEATURES=SQLEngine,FullText', '/TCPENABLED=0']);
        // the directories in install-arguments also turn off the move away from a volume with large sectors
        assert.deepEqual(utils.findInstanceDirArgs.mock.calls[0].arguments, [['FEATURES', 'TCPENABLED', 'INSTANCEDIR']]);
    });
    it('uses the instance name from install-arguments everywhere', async () => {
        utils.gatherInputs.mock.mockImplementation(() => defaultInputs({ installArgs: ['/INSTANCENAME="SQL2022"'] }));
        core.isDebug.mock.mockImplementation(() => true);
        await install();
        const args = exec.exec.mock.calls[0].arguments[1] as string[];
        assert.deepEqual(args.filter((arg) => arg.startsWith('/INSTANCENAME')), ['/INSTANCENAME="SQL2022"']);
        assert.deepEqual(core.setOutput.mock.calls[1].arguments, ['instance-name', 'SQL2022']);
        assert.deepEqual(utils.waitForDatabase.mock.calls[0].arguments, ['secret password', 'SQL2022']);
        assert.deepEqual(utils.gatherErrorLogs.mock.calls[0].arguments, ['SQL2022']);
    });
    it('rejects an SA password in install-arguments before it downloads anything', async () => {
        utils.gatherInputs.mock.mockImplementation(() => defaultInputs({ installArgs: ['/SAPWD=hunter2'], odbcVersion: '18' }));
        await assert.rejects(() => install(), { message: /sa-password input/ });
        assert.equal(installOdbc.mock.callCount(), 0);
        assert.equal(utils.downloadBoxInstaller.mock.callCount(), 0);
        assert.equal(exec.exec.mock.callCount(), 0);
    });
    it('escapes the password and collation so that setup gets them unchanged', async () => {
        utils.gatherInputs.mock.mockImplementation(() => defaultInputs({
            version: 'box',
            password: 'Ab1"cd ef\\',
            collation: 'Odd"Collation',
        }));
        await install();
        const args = exec.exec.mock.calls[0].arguments[1] as string[];
        assert.ok(args.includes('/SAPWD="Ab1\\"cd ef\\\\"'), `got ${args.find((arg) => arg.startsWith('/SAPWD='))}`);
        assert.ok(args.includes('/SQLCOLLATION="Odd\\"Collation"'));
        // the arguments after the password must stay separate arguments
        assert.equal(args[args.indexOf('/SAPWD="Ab1\\"cd ef\\\\"') + 1], '/IACCEPTSQLSERVERLICENSETERMS');
        // the action's own outputs and readiness check use the password as it was given
        assert.deepEqual(core.setOutput.mock.calls[0].arguments, ['sa-password', 'Ab1"cd ef\\']);
        assert.deepEqual(utils.waitForDatabase.mock.calls[0].arguments, ['Ab1"cd ef\\', 'MSSQLSERVER']);
    });
    it('warns and waits for the database if setup requests a reboot', async () => {
        exec.exec.mock.mockImplementation(async () => 3010);
        await install();
        assert.equal(core.warning.mock.callCount(), 1);
        assert.equal(core.warning.mock.calls[0].arguments[0], 'SQL Server setup succeeded but requested a reboot (exit code 3010); continuing without rebooting');
        assert.equal(utils.waitForDatabase.mock.callCount(), 1);
        assert.deepEqual(core.setOutput.mock.calls.map((c) => c.arguments), [['sa-password', 'secret password'], ['instance-name', 'MSSQLSERVER']]);
    });
    it('fails if the database is not ready after setup requests a reboot', async () => {
        exec.exec.mock.mockImplementation(async () => 3010);
        utils.waitForDatabase.mock.mockImplementation(async () => ({ status: 'not-ready', attempts: 6 }));
        await assert.rejects(() => install(), {
            message: 'Database not ready after 6 attempts; setup requested a reboot (exit code 3010) that could not be performed',
        });
        assert.equal(utils.waitForDatabase.mock.callCount(), 1);
        assert.equal(utils.gatherSummaryFiles.mock.calls[0].arguments[0], true);
    });
    it('fails if sqlcmd cannot run after setup requests a reboot', async () => {
        exec.exec.mock.mockImplementation(async () => 3010);
        utils.waitForDatabase.mock.mockImplementation(async () => ({ status: 'unavailable', reason: 'Unable to locate executable file: sqlcmd.' }));
        await assert.rejects(() => install(), {
            message: 'Unable to check that the database is ready after setup requested a reboot (exit code 3010) that could not be performed, because sqlcmd could not run: Unable to locate executable file: sqlcmd.',
        });
        assert.equal(utils.gatherSummaryFiles.mock.calls[0].arguments[0], true);
    });
    it('fails if setup exits with any other non-zero code', async () => {
        exec.exec.mock.mockImplementation(async () => 1);
        await assert.rejects(() => install(), { message: 'SQL Server setup failed with exit code 1' });
        assert.equal(utils.waitForDatabase.mock.callCount(), 0);
        assert.equal(core.setOutput.mock.callCount(), 0);
        assert.equal(utils.gatherSummaryFiles.mock.calls[0].arguments[0], true);
    });
    it('runs an exe install', async () => {
        utils.gatherInputs.mock.mockImplementation(() => defaultInputs({ version: 'exe' }));
        await install();
        assert.equal(exec.exec.mock.calls[0].arguments[0], '"C:\\tmp\\exe\\setup.exe"');
    });
    it('runs an ssei install', async () => {
        utils.gatherInputs.mock.mockImplementation(() => defaultInputs({ version: 'ssei' }));
        await install();
        assert.equal(exec.exec.mock.calls[0].arguments[0], '"C:\\tmp\\ssei\\setup.exe"');
    });
    it('uses cached SSEI media without running the bootstrapper again', async () => {
        utils.gatherInputs.mock.mockImplementation(() => defaultInputs({ version: 'ssei' }));
        tc.find.mock.mockImplementation(() => 'C:\\tool-cache\\sqlserver\\2025');
        await install();
        assert.deepEqual(tc.find.mock.calls[0].arguments, ['sqlserver', toCacheVersion('2025', ['https://example.com/ssei.exe']), undefined]);
        assert.equal(exec.exec.mock.calls[0].arguments[0], '"C:\\tool-cache\\sqlserver\\2025\\setup.exe"');
        assert.equal(utils.downloadSseiInstaller.mock.callCount(), 0);
    });
    it('downloads cumulative updates', async () => {
        utils.gatherInputs.mock.mockImplementation(() => defaultInputs({ version: 'exe', installUpdates: true }));
        await install();
        const args = exec.exec.mock.calls[0].arguments[1] as string[];
        assert.ok(args.includes('/UPDATEENABLED=1'));
        assert.ok(args.includes('/UpdateSource="C:\\tmp\\exe"'));
    });
    it('downloads cumulative updates for an ssei install', async () => {
        utils.gatherInputs.mock.mockImplementation(() => defaultInputs({ version: 'ssei', installUpdates: true }));
        await install();
        assert.equal(utils.downloadUpdateInstaller.mock.calls[0].arguments[0], VERSIONS.get('ssei'));
        const call = exec.exec.mock.calls[0];
        assert.equal(call.arguments[0], '"C:\\tmp\\ssei\\setup.exe"');
        const args = call.arguments[1] as string[];
        assert.ok(args.includes('/UPDATEENABLED=1'));
        assert.ok(args.includes('/UpdateSource="C:\\tmp\\exe"'));
    });
    it('uses cached updates if found', async () => {
        tc.find.mock.mockImplementation((tool: string) => tool === 'sqlupdate' ? 'C:\\tool-cache\\sql-update' : '');
        utils.gatherInputs.mock.mockImplementation(() => defaultInputs({ version: 'exe', installUpdates: true }));
        await install();
        assert.deepEqual(tc.find.mock.calls[1].arguments, ['sqlupdate', toCacheVersion('2019', ['https://example.com/update.exe']), undefined]);
        assert.equal(utils.downloadUpdateInstaller.mock.callCount(), 0);
        const args = exec.exec.mock.calls[0].arguments[1] as string[];
        assert.ok(args.includes('/UPDATEENABLED=1'));
        assert.ok(args.includes('/UpdateSource="C:\\tool-cache\\sql-update"'));
    });
    for (const error of [new Error('Unable to fetch cumulative update page: HTTP 403'), 'Unable to fetch cumulative update page: HTTP 403']) {
        it(`installs without updates and warns if requested updates fail with ${typeof error}`, async () => {
            utils.gatherInputs.mock.mockImplementation(() => defaultInputs({ installUpdates: true }));
            utils.downloadUpdateInstaller.mock.mockImplementation(async () => {
                throw error;
            });
            await install();
            const args = exec.exec.mock.calls[0].arguments[1] as string[];
            assert.ok(!args.includes('/UPDATEENABLED=1'));
            assert.ok(!args.some((arg) => arg.startsWith('/UpdateSource=')));
            assert.equal(core.warning.mock.callCount(), 1);
            assert.equal(core.warning.mock.calls[0].arguments[0], 'Unable to download cumulative updates; installing without updates. Unable to fetch cumulative update page: HTTP 403');
        });
    }
    const updateSwitches = () => (exec.exec.mock.calls[0].arguments[1] as string[]).filter((arg) => /^\/update/i.test(arg));
    it('stops setup from searching for updates without install-updates', async () => {
        await install();
        assert.deepEqual(updateSwitches(), ['/UPDATEENABLED=0']);
    });
    it('stops setup from searching for updates if the download fails', async () => {
        utils.gatherInputs.mock.mockImplementation(() => defaultInputs({ installUpdates: true }));
        utils.downloadUpdateInstaller.mock.mockImplementation(async () => {
            throw new Error('HTTP 403');
        });
        await install();
        assert.deepEqual(updateSwitches(), ['/UPDATEENABLED=0']);
    });
    it('passes no update switch to a setup that does not know it', async () => {
        VERSIONS.set('box', { ...VERSIONS.get('box')!, noUpdateSwitch: true });
        await install();
        assert.deepEqual(updateSwitches(), []);
    });
    it('lets install-arguments turn the update search on', async () => {
        utils.gatherInputs.mock.mockImplementation(() => defaultInputs({ installArgs: ['/UpdateEnabled=True'] }));
        await install();
        assert.deepEqual(updateSwitches(), ['/UpdateEnabled=True']);
    });
    it('skips cumulative updates if no update url', async () => {
        utils.gatherInputs.mock.mockImplementation(() => defaultInputs({ version: 'minOs', installUpdates: true }));
        await install();
        assert.deepEqual(updateSwitches(), ['/UPDATEENABLED=0']);
    });
    it('uses cached tool if found', async () => {
        tc.find.mock.mockImplementation((tool: string) => tool === 'sqlserver' ? 'C:\\tool-cache\\sql-server' : '');
        await install();
        assert.deepEqual(tc.find.mock.calls[0].arguments, [
            'sqlserver', toCacheVersion('2022', ['https://example.com/installer.exe', 'https://example.com/installer.box']), undefined,
        ]);
        assert.equal(exec.exec.mock.calls[0].arguments[0], '"C:\\tool-cache\\sql-server\\setup.exe"');
    });
    it('errors on os max support', async () => {
        utils.gatherInputs.mock.mockImplementation(() => defaultInputs({ version: 'maxOs' }));
        await assert.rejects(() => install(), {
            message: 'Microsoft Windows Server 2022 Datacenter is not supported for SQL Server maxOs. Please use windows-2019. Alternatively, set skip-os-check to attempt the installation anyway.',
        });
    });
    it('names the client edition in the os support error', async () => {
        utils.getOsVersion.mock.mockImplementation(async () => ({ name: 'Microsoft Windows 11 Pro', serverVersion: 2022 }));
        utils.gatherInputs.mock.mockImplementation(() => defaultInputs({ version: 'maxOs' }));
        await assert.rejects(() => install(), {
            message: 'Microsoft Windows 11 Pro is not supported for SQL Server maxOs. Please use windows-2019. Alternatively, set skip-os-check to attempt the installation anyway.',
        });
    });
    it('errors on os min support', async () => {
        utils.getOsVersion.mock.mockImplementation(async () => serverOs(2019));
        utils.gatherInputs.mock.mockImplementation(() => defaultInputs({ version: 'minOs' }));
        await assert.rejects(() => install(), {
            message: 'Microsoft Windows Server 2019 Datacenter is not supported for SQL Server minOs. Please use windows-2022. Alternatively, set skip-os-check to attempt the installation anyway.',
        });
    });
    it('errors on os min & max support', async () => {
        utils.getOsVersion.mock.mockImplementation(async () => serverOs(2016));
        utils.gatherInputs.mock.mockImplementation(() => defaultInputs({ version: 'minMaxOs' }));
        await assert.rejects(() => install(), {
            message: 'Microsoft Windows Server 2016 Datacenter is not supported for SQL Server minMaxOs. Please use windows-2019 to windows-2022. Alternatively, set skip-os-check to attempt the installation anyway.',
        });
    });
    for (const [description, inputs, lookups] of [
        ['looks up the os version for a version with an os limit', { version: 'minMaxOs' }, 1],
        ['does not look up the os version for a version without an os limit', { version: 'exe' }, 0],
        ['does not look up the os version when the os checks are skipped', { version: 'minMaxOs', skipOsCheck: true }, 0],
    ] as const) {
        it(description, async () => {
            utils.gatherInputs.mock.mockImplementation(() => defaultInputs(inputs));
            await install();
            assert.equal(utils.getOsVersion.mock.callCount(), lookups);
        });
    }
    it('continues if no os version found', async () => {
        utils.getOsVersion.mock.mockImplementation(async () => null);
        utils.gatherInputs.mock.mockImplementation(() => defaultInputs({ version: 'maxOs' }));
        await install();
        assert.equal(exec.exec.mock.calls[0].arguments[0], '"C:\\tmp\\exe\\setup.exe"');
    });
    it('continues if os version is good', async () => {
        utils.getOsVersion.mock.mockImplementation(async () => serverOs(2019));
        utils.gatherInputs.mock.mockImplementation(() => defaultInputs({ version: 'maxOs' }));
        await install();
        assert.equal(exec.exec.mock.calls[0].arguments[0], '"C:\\tmp\\exe\\setup.exe"');
    });
    it('skips os checks when needed', async () => {
        utils.gatherInputs.mock.mockImplementation(() => defaultInputs({ version: 'maxOs', skipOsCheck: true }));
        await install();
        assert.equal(exec.exec.mock.calls[0].arguments[0], '"C:\\tmp\\exe\\setup.exe"');
    });
    it('skips os checks on a platform other than Windows when needed', async () => {
        core.platform.platform = 'linux';
        utils.gatherInputs.mock.mockImplementation(() => defaultInputs({ version: 'maxOs', skipOsCheck: true }));
        await install();
        assert.ok(core.info.mock.calls.some((c) => c.arguments[0] === 'Skipping OS checks'));
        assert.equal(exec.exec.mock.callCount(), 1);
        assert.equal(exec.exec.mock.calls[0].arguments[0], '"C:\\tmp\\exe\\setup.exe"');
    });
    it('warns and carries on if the database is not ready', async () => {
        utils.waitForDatabase.mock.mockImplementation(async () => ({ status: 'not-ready', attempts: 6 }));
        await install();
        assert.equal(utils.waitForDatabase.mock.callCount(), 1);
        assert.deepEqual(core.warning.mock.calls.map((c) => c.arguments[0]), ['Database not ready after 6 attempts, moving on']);
        assert.equal(utils.gatherSummaryFiles.mock.calls[0].arguments[0], false);
    });
    it('warns and skips the readiness check if sqlcmd cannot run', async () => {
        utils.waitForDatabase.mock.mockImplementation(async () => ({ status: 'unavailable', reason: 'Unable to locate executable file: sqlcmd.' }));
        await install();
        assert.deepEqual(core.warning.mock.calls.map((c) => c.arguments[0]), ['Skipping the readiness check because sqlcmd could not run: Unable to locate executable file: sqlcmd.']);
        assert.deepEqual(core.setOutput.mock.calls.map((c) => c.arguments), [['sa-password', 'secret password'], ['instance-name', 'MSSQLSERVER']]);
        assert.ok(core.info.mock.calls.some((c) => c.arguments[0] === 'SQL Server box installed'));
        assert.equal(utils.gatherSummaryFiles.mock.calls[0].arguments[0], false);
    });
    it('checks the database in its own log group', async () => {
        let group: string | undefined;
        core.group.mock.mockImplementation(async (name: string, cb: () => unknown) => {
            group = name;
            try {
                return await cb();
            } finally {
                group = undefined;
            }
        });
        let checkedIn: string | undefined;
        utils.waitForDatabase.mock.mockImplementation(async () => {
            checkedIn = group;
            return { status: 'ready', attempts: 1 };
        });
        await install();
        assert.equal(checkedIn, 'Waiting for database');
        assert.deepEqual(utils.waitForDatabase.mock.calls[0].arguments, ['secret password', 'MSSQLSERVER']);
    });
    it('does not check the database if wait-for-ready is false', async () => {
        utils.gatherInputs.mock.mockImplementation(() => defaultInputs({ wait: false }));
        await install();
        assert.equal(utils.waitForDatabase.mock.callCount(), 0);
        assert.ok(!core.group.mock.calls.some((c) => c.arguments[0] === 'Waiting for database'));
        assert.equal(core.warning.mock.callCount(), 0);
    });
    it('fetches summary files', async () => {
        utils.gatherInputs.mock.mockImplementation(() => defaultInputs({ wait: false }));
        readFile.mock.mockImplementation(async () => Buffer.from('test data'));
        utils.gatherSummaryFiles.mock.mockImplementation(async () => ['C:\\tmp\\summary.txt']);
        await install();
        assert.equal(core.startGroup.mock.callCount(), 1);
        assert.equal(core.startGroup.mock.calls[0].arguments[0], 'summary.txt');
        assert.ok(core.info.mock.calls.some((c) => c.arguments[0] === 'test data'));
        assert.equal(core.endGroup.mock.callCount(), 1);
    });
    it('fetches summary files with details on errors', async () => {
        readFile.mock.mockImplementation(async () => Buffer.from('test data'));
        utils.gatherSummaryFiles.mock.mockImplementation(async () => ['C:\\tmp\\summary.txt']);
        exec.exec.mock.mockImplementation(async () => { throw new Error('synthetic error'); });
        await assert.rejects(() => install(), { message: 'synthetic error' });
        assert.equal(utils.gatherSummaryFiles.mock.callCount(), 1);
        assert.equal(utils.gatherSummaryFiles.mock.calls[0].arguments[0], true);
        assert.equal(core.startGroup.mock.callCount(), 1);
        assert.equal(core.startGroup.mock.calls[0].arguments[0], 'summary.txt');
        assert.ok(core.info.mock.calls.some((c) => c.arguments[0] === 'test data'));
        assert.equal(core.endGroup.mock.callCount(), 1);
    });
    it('fetches summary detail files during debug', async () => {
        readFile.mock.mockImplementation(async () => Buffer.from('test data'));
        utils.gatherSummaryFiles.mock.mockImplementation(async () => ['C:\\tmp\\summary.txt']);
        core.isDebug.mock.mockImplementation(() => true);
        await install();
        assert.equal(utils.gatherSummaryFiles.mock.callCount(), 1);
        assert.equal(utils.gatherSummaryFiles.mock.calls[0].arguments[0], true);
        assert.ok(core.info.mock.calls.some((c) => c.arguments[0] === 'test data'));
    });
    it('does not fetch error logs after a successful install', async () => {
        utils.gatherInputs.mock.mockImplementation(() => defaultInputs({ wait: false }));
        await install();
        assert.equal(utils.gatherErrorLogs.mock.callCount(), 0);
    });
    it('fetches error logs after the summary files on errors', async () => {
        readFile.mock.mockImplementation(async (path: string) => Buffer.from(`contents of ${path}`));
        utils.gatherSummaryFiles.mock.mockImplementation(async () => ['C:\\tmp\\summary.txt', 'C:\\tmp\\detail.txt']);
        utils.gatherErrorLogs.mock.mockImplementation(async () => ['C:\\mssql\\ERRORLOG.1', 'C:\\mssql\\ERRORLOG']);
        exec.exec.mock.mockImplementation(async () => 1);
        await assert.rejects(() => install(), { message: 'SQL Server setup failed with exit code 1' });
        assert.equal(utils.gatherErrorLogs.mock.callCount(), 1);
        assert.equal(utils.gatherErrorLogs.mock.calls[0].arguments[0], 'MSSQLSERVER');
        assert.deepEqual(core.startGroup.mock.calls.map((c) => c.arguments[0]), [
            'summary.txt',
            'detail.txt',
            'ERRORLOG.1',
            'ERRORLOG',
        ]);
        assert.ok(core.info.mock.calls.some((c) => c.arguments[0] === 'contents of C:\\mssql\\ERRORLOG'));
        assert.equal(core.endGroup.mock.callCount(), 4);
    });
    it('fetches error logs during debug', async () => {
        readFile.mock.mockImplementation(async () => Buffer.from('test data'));
        utils.gatherErrorLogs.mock.mockImplementation(async () => ['C:\\mssql\\ERRORLOG']);
        core.isDebug.mock.mockImplementation(() => true);
        await install();
        assert.equal(utils.gatherErrorLogs.mock.callCount(), 1);
        assert.equal(core.startGroup.mock.calls.at(-1)?.arguments[0], 'ERRORLOG');
    });
    it('decodes UTF-16LE log files', async () => {
        readFile.mock.mockImplementation(async () => Buffer.concat([
            Buffer.from([0xff, 0xfe]),
            Buffer.from('Server process ID is 1234.', 'utf16le'),
        ]));
        utils.gatherErrorLogs.mock.mockImplementation(async () => ['C:\\mssql\\ERRORLOG']);
        exec.exec.mock.mockImplementation(async () => { throw new Error('synthetic error'); });
        await assert.rejects(() => install(), { message: 'synthetic error' });
        assert.ok(core.info.mock.calls.some((c) => c.arguments[0] === 'Server process ID is 1234.'));
    });
    for (const error of [new Error('synthetic read error'), 'synthetic read error']) {
        it(`warns about log files it cannot read with ${typeof error} and outputs the rest`, async () => {
            readFile.mock.mockImplementation(async (path: string) => {
                if (path === 'C:\\mssql\\ERRORLOG') {
                    throw error;
                }
                return Buffer.from('test data');
            });
            utils.gatherSummaryFiles.mock.mockImplementation(async () => ['C:\\tmp\\summary.txt']);
            utils.gatherErrorLogs.mock.mockImplementation(async () => ['C:\\mssql\\ERRORLOG']);
            exec.exec.mock.mockImplementation(async () => { throw new Error('synthetic error'); });
            await assert.rejects(() => install(), { message: 'synthetic error' });
            assert.equal(core.warning.mock.callCount(), 1);
            assert.equal(core.warning.mock.calls[0].arguments[0], 'Unable to read C:\\mssql\\ERRORLOG: synthetic read error');
            assert.deepEqual(core.startGroup.mock.calls.map((c) => c.arguments[0]), ['summary.txt']);
            assert.ok(core.info.mock.calls.some((c) => c.arguments[0] === 'test data'));
        });
    }
    for (const error of [new Error('synthetic glob error'), 'synthetic glob error']) {
        it(`warns about setup logs it cannot find with ${typeof error} and outputs the error logs`, async () => {
            readFile.mock.mockImplementation(async () => Buffer.from('test data'));
            utils.gatherSummaryFiles.mock.mockImplementation(async () => { throw error; });
            utils.gatherErrorLogs.mock.mockImplementation(async () => ['C:\\mssql\\ERRORLOG']);
            exec.exec.mock.mockImplementation(async () => { throw new Error('synthetic error'); });
            await assert.rejects(() => install(), { message: 'synthetic error' });
            assert.deepEqual(core.warning.mock.calls.map((c) => c.arguments[0]), ['Unable to find SQL Server setup logs: synthetic glob error']);
            assert.deepEqual(core.startGroup.mock.calls.map((c) => c.arguments[0]), ['ERRORLOG']);
        });
    }
    it('warns about error logs it cannot find and outputs the setup logs', async () => {
        readFile.mock.mockImplementation(async () => Buffer.from('test data'));
        utils.gatherSummaryFiles.mock.mockImplementation(async () => ['C:\\tmp\\summary.txt']);
        utils.gatherErrorLogs.mock.mockImplementation(async () => { throw new Error('synthetic registry error'); });
        exec.exec.mock.mockImplementation(async () => { throw new Error('synthetic error'); });
        await assert.rejects(() => install(), { message: 'synthetic error' });
        assert.deepEqual(core.warning.mock.calls.map((c) => c.arguments[0]), ['Unable to find SQL Server error logs: synthetic registry error']);
        assert.deepEqual(core.startGroup.mock.calls.map((c) => c.arguments[0]), ['summary.txt']);
    });
    it('still succeeds if it cannot find the setup logs', async () => {
        utils.gatherInputs.mock.mockImplementation(() => defaultInputs({ wait: false }));
        utils.gatherSummaryFiles.mock.mockImplementation(async () => { throw new Error('synthetic glob error'); });
        await install();
        assert.deepEqual(core.warning.mock.calls.map((c) => c.arguments[0]), ['Unable to find SQL Server setup logs: synthetic glob error']);
    });
    it('still succeeds if it cannot find the error logs during debug', async () => {
        utils.gatherInputs.mock.mockImplementation(() => defaultInputs({ wait: false }));
        core.isDebug.mock.mockImplementation(() => true);
        utils.gatherErrorLogs.mock.mockImplementation(async () => { throw new Error('synthetic registry error'); });
        await install();
        assert.deepEqual(core.warning.mock.calls.map((c) => c.arguments[0]), ['Unable to find SQL Server error logs: synthetic registry error']);
    });
    it('installs native client if needed', async () => {
        utils.gatherInputs.mock.mockImplementation(() => defaultInputs({ wait: false, nativeClientVersion: '11' }));
        await install();
        assert.equal(installNativeClient.mock.callCount(), 1);
        assert.equal(installNativeClient.mock.calls[0].arguments[0], '11');
    });
    it('installs odbc driver if needed', async () => {
        utils.gatherInputs.mock.mockImplementation(() => defaultInputs({ wait: false, nativeClientVersion: '11', odbcVersion: '18' }));
        await install();
        assert.equal(installNativeClient.mock.callCount(), 1);
        assert.equal(installNativeClient.mock.calls[0].arguments[0], '11');
        assert.equal(installOdbc.mock.callCount(), 1);
        assert.equal(installOdbc.mock.calls[0].arguments[0], '18');
    });
});
