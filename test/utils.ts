import { randomBytes, randomUUID } from 'node:crypto';
// static imports bind before the mock.module() calls below, so this is the real readFile
import { readFile } from 'node:fs/promises';
import { win32 } from 'node:path';
import { Readable } from 'node:stream';
import { describe, it, beforeEach, afterEach, mock } from 'node:test';
import assert from 'node:assert/strict';
import { load } from 'js-yaml';
import type { Inputs } from '../src/utils.ts';

const action = load(await readFile(new URL('../action.yml', import.meta.url), 'utf8')) as { inputs: Record<string, unknown> };

const core = {
    getInput: mock.fn(() => ''),
    getMultilineInput: mock.fn(() => [] as string[]),
    getBooleanInput: mock.fn(() => false),
    setSecret: mock.fn(),
    info: mock.fn(),
    debug: mock.fn(),
    warning: mock.fn(),
    notice: mock.fn(),
    startGroup: mock.fn(),
    endGroup: mock.fn(),
    isDebug: mock.fn(() => false),
    platform: {
        getDetails: mock.fn(),
    },
};
const exec = {
    exec: mock.fn(async () => 0),
    getExecOutput: mock.fn(async () => ({ exitCode: 1, stdout: '', stderr: '' })),
};
const tc = {
    downloadTool: mock.fn(async () => `C:\\tmp\\${randomUUID()}`),
    cacheFile: mock.fn(async () => `C:\\tools\\${randomUUID()}`),
    cacheDir: mock.fn(async () => `C:\\tools\\${randomUUID()}`),
};
const io = { mv: mock.fn(async () => {}) };
const globCreate = mock.fn(async () => ({ glob: async () => [] as string[] }));
const glob = { create: globCreate };

// Node's fetch gets the cumulative update page when no proxy applies
const fetchResponse = {
    ok: true,
    status: 200,
    text: mock.fn(async () => ''),
};
const fetchMock = mock.fn(async () => fetchResponse);
globalThis.fetch = fetchMock as unknown as typeof fetch;
// through a proxy, the cumulative update page is fetched with @actions/http-client, and the action reads the
// response as a stream
const pageResponse = {
    statusCode: 200,
    body: mock.fn(async (): Promise<string> => ''),
};
function pageMessage(statusCode: number, body: () => Promise<string>, headers: Record<string, string> = {}) {
    return Object.assign(Readable.from((async function* () {
        yield await body();
    })()), { statusCode, headers });
}
const httpGet = mock.fn(async () => ({ message: pageMessage(pageResponse.statusCode, pageResponse.body) }));
const httpDispose = mock.fn();
const httpClients: unknown[][] = [];
class HttpClient {
    get = httpGet;
    dispose = httpDispose;
    constructor(...args: unknown[]) {
        httpClients.push(args);
    }
}

const mkdtemp = mock.fn(async (prefix: string) => `${prefix}unique`);
// installer extraction expects setup.exe in its sqlserver-setup-* directory; `files` are listed everywhere else
function mediaFiles(files: string[]) {
    return async (path: string) => (path.includes('sqlserver-setup-') ? ['setup.exe'] : files);
}
const readdir = mock.fn(mediaFiles([]));
const generateFileHash = mock.fn(async () => randomBytes(32));
const delay = mock.fn(async (milliseconds: number) => { assert.ok(milliseconds > 0); });

mock.module('@actions/core', { namedExports: core });
mock.module('@actions/exec', { namedExports: exec });
mock.module('@actions/tool-cache', { namedExports: tc });
mock.module('@actions/io', { namedExports: io });
mock.module('@actions/glob', { namedExports: glob });
mock.module('@actions/http-client', { namedExports: { HttpClient } });
mock.module('node:fs/promises', { namedExports: { mkdtemp, readdir } });
mock.module('node:path', { namedExports: { ...win32 }, defaultExport: win32 });
mock.module('node:timers/promises', { namedExports: { setTimeout: delay } });
mock.module('../src/crypto.ts', { namedExports: { generateFileHash } });

const utils = await import('../src/utils.ts');
const { toCacheVersion } = await import('../src/tool-cache.ts');

/**
 * Set environment variables for a suite's tests, and restore them after each one. An undefined value removes the
 * variable.
 */
function useEnv(values: () => Record<string, string | undefined>) {
    const original: Record<string, string | undefined> = {};
    beforeEach(() => {
        for (const [name, value] of Object.entries(values())) {
            original[name] = process.env[name];
            if (value === undefined) {
                delete process.env[name];
            } else {
                process.env[name] = value;
            }
        }
    });
    // restore in the reverse order: Windows treats https_proxy and HTTPS_PROXY as one variable, so the first save has
    // the value and must be restored last
    afterEach(() => {
        for (const [name, value] of Object.entries(original).reverse()) {
            if (value === undefined) {
                delete process.env[name];
            } else {
                process.env[name] = value;
            }
        }
    });
}

/**
 * Set the ProgramFiles environment variable for a suite's tests, and restore it after each one.
 */
function useProgramFiles(value: string) {
    const original = process.env.ProgramFiles;
    beforeEach(() => {
        process.env.ProgramFiles = value;
    });
    afterEach(() => {
        if (original === undefined) {
            delete process.env.ProgramFiles;
        } else {
            process.env.ProgramFiles = original;
        }
    });
}

function resetAll() {
    const fns = [
        core.getInput, core.getMultilineInput, core.getBooleanInput, core.setSecret,
        core.info, core.debug, core.warning, core.notice,
        core.startGroup, core.endGroup, core.isDebug, core.platform.getDetails,
        exec.exec, exec.getExecOutput,
        tc.downloadTool, tc.cacheFile, tc.cacheDir,
        io.mv, globCreate, fetchMock, fetchResponse.text, httpGet, httpDispose, pageResponse.body,
        mkdtemp, readdir, generateFileHash, delay,
    ];
    for (const fn of fns) fn.mock.resetCalls();
    core.getInput.mock.mockImplementation(() => '');
    core.getMultilineInput.mock.mockImplementation(() => []);
    core.getBooleanInput.mock.mockImplementation(() => false);
    core.isDebug.mock.mockImplementation(() => false);
    exec.exec.mock.mockImplementation(async () => 0);
    exec.getExecOutput.mock.mockImplementation(async () => ({ exitCode: 1, stdout: '', stderr: '' }));
    tc.downloadTool.mock.mockImplementation(async () => `C:\\tmp\\${randomUUID()}`);
    tc.cacheFile.mock.mockImplementation(async () => `C:\\tools\\${randomUUID()}`);
    tc.cacheDir.mock.mockImplementation(async () => `C:\\tools\\${randomUUID()}`);
    io.mv.mock.mockImplementation(async () => {});
    globCreate.mock.mockImplementation(async () => ({ glob: async () => [] }));
    fetchResponse.ok = true;
    fetchResponse.status = 200;
    fetchResponse.text.mock.mockImplementation(async () => '');
    fetchMock.mock.mockImplementation(async () => fetchResponse);
    pageResponse.statusCode = 200;
    pageResponse.body.mock.mockImplementation(async () => '');
    httpGet.mock.mockImplementation(async () => ({ message: pageMessage(pageResponse.statusCode, pageResponse.body) }));
    httpClients.length = 0;
    mkdtemp.mock.mockImplementation(async (prefix: string) => `${prefix}unique`);
    readdir.mock.mockImplementation(mediaFiles([]));
    generateFileHash.mock.mockImplementation(async () => randomBytes(32));
}

describe('utils', () => {
    beforeEach(() => {
        resetAll();
    });
    describe('.getOsVersion()', () => {
        beforeEach(() => {
            core.platform.getDetails.mock.mockImplementation(async () => ({
                name: 'Microsoft Windows Server 2019 Datacenter',
                platform: 'win32',
                arch: 'x64',
                version: '10.0.17763',
                isWindows: true,
                isMacOS: false,
                isLinux: false,
            }));
        });
        for (const [name, version, serverVersion] of [
            ['Microsoft Windows Server 2016 Datacenter', '10.0.14393', 2016],
            ['Microsoft Windows Server 2019 Datacenter', '10.0.17763', 2019],
            ['Microsoft Windows Server 2022 Datacenter', '10.0.20348', 2022],
            ['Microsoft Windows Server 2025 Datacenter', '10.0.26100', 2025],
            // client editions have no server release of their own, and their names have another number in them
            ['Microsoft Windows 10 Enterprise LTSC', '10.0.17763', 2019],
            ['Microsoft Windows 10 Pro', '10.0.19045', 2019],
            ['Microsoft Windows 11 Pro', '10.0.22000', 2022],
            ['Microsoft Windows 11 Enterprise', '10.0.26200', 2025],
            // a release that is newer than the ones the action knows
            ['Microsoft Windows Server vNext Datacenter', '10.0.30000', 2025],
        ] as const) {
            it(`returns ${serverVersion} for ${name} (${version})`, async () => {
                core.platform.getDetails.mock.mockImplementation(async () => ({
                    name,
                    platform: 'win32',
                    arch: 'x64',
                    version,
                    isWindows: true,
                    isMacOS: false,
                    isLinux: false,
                }));
                assert.deepEqual(await utils.getOsVersion(), { name, serverVersion });
            });
        }
        it('adds output when debugging', async () => {
            core.isDebug.mock.mockImplementation(() => true);
            await utils.getOsVersion();
            assert.equal(core.isDebug.mock.callCount(), 1);
            assert.equal(core.startGroup.mock.callCount(), 1);
            assert.equal(core.startGroup.mock.calls[0].arguments[0], 'OS details');
            assert.equal(core.debug.mock.callCount(), 1);
            assert.equal(core.debug.mock.calls[0].arguments[0], 'name: Microsoft Windows Server 2019 Datacenter\nplatform: win32\narch: x64\nversion: 10.0.17763\nisWindows: true\nisMacOS: false\nisLinux: false');
            assert.equal(core.endGroup.mock.callCount(), 1);
        });
        it('fails gracefully when error is thrown', async () => {
            const err = new Error('synthetic error');
            core.platform.getDetails.mock.mockImplementation(async () => { throw err; });
            const res = await utils.getOsVersion();
            assert.equal(res, null);
            assert.equal(core.warning.mock.callCount(), 1);
            assert.equal(core.warning.mock.calls[0].arguments[0], err);
        });
        for (const [description, version] of [
            ['no version', ''],
            ['a version with no build number', '10.0'],
            ['a version that is not a number', 'not.a.number'],
            ['a build older than the ones the action knows', '10.0.10240'],
        ]) {
            it(`returns null for ${description}`, async () => {
                core.platform.getDetails.mock.mockImplementation(async () => ({
                    name: 'Microsoft Windows Server 2022 Datacenter',
                    platform: 'win32',
                    arch: 'x64',
                    version,
                    isWindows: true,
                    isMacOS: false,
                    isLinux: false,
                }));
                assert.equal(await utils.getOsVersion(), null);
                assert.equal(core.warning.mock.callCount(), 0);
            });
        }
    });
    describe('.gatherInputs()', () => {
        function setupInputs(overrides: Record<string, string> = {}) {
            const inputs: Record<string, string> = {
                'sqlserver-version': '',
                'sa-password': 'secret password',
                'db-collation': 'SQL_Latin1_General_CP1_CI_AS',
                'native-client-version': '',
                'odbc-version': '',
                ...overrides,
            };
            core.getInput.mock.mockImplementation((name: string) => inputs[name] ?? '');
            core.getMultilineInput.mock.mockImplementation(() => []);
            core.getBooleanInput.mock.mockImplementation((name: string) => name === 'wait-for-ready');
        }
        it('constructs input object', () => {
            setupInputs({ 'sqlserver-version': 'sql-2022' });
            const res = utils.gatherInputs();
            assert.deepEqual(res, {
                version: '2022',
                password: 'secret password',
                collation: 'SQL_Latin1_General_CP1_CI_AS',
                installArgs: [],
                wait: true,
                skipOsCheck: false,
                nativeClientVersion: '',
                odbcVersion: '',
                installUpdates: false,
            });
        });
        it('constructs input object with no sql- prefix', () => {
            setupInputs({ 'sqlserver-version': '2022' });
            const res = utils.gatherInputs();
            assert.equal(res.version, '2022');
        });
        for (const version of ['2025', 'sql-2025', 'sql-latest']) {
            it(`selects SQL Server 2025 for ${version}`, () => {
                setupInputs({ 'sqlserver-version': version });
                assert.equal(utils.gatherInputs().version, '2025');
            });
        }
        it('constructs input object with "latest" version', () => {
            setupInputs({ 'sqlserver-version': 'latest' });
            const res = utils.gatherInputs();
            assert.equal(res.version, '2025');
        });
        it('constructs input object with default version', () => {
            setupInputs({ 'sqlserver-version': '' });
            const res = utils.gatherInputs();
            assert.equal(res.version, '2025');
        });
        it('masks the SA password', () => {
            setupInputs();
            utils.gatherInputs();
            assert.deepEqual(core.setSecret.mock.calls.map((c) => c.arguments), [['secret password']]);
        });
        it('also masks the escaped form that the command lines show', () => {
            setupInputs({ 'sa-password': 'Ab1 cd\\' });
            const res = utils.gatherInputs();
            assert.equal(res.password, 'Ab1 cd\\');
            assert.deepEqual(core.setSecret.mock.calls.map((c) => c.arguments), [['Ab1 cd\\'], ['Ab1 cd\\\\']]);
        });
        it('rejects a password with a double quote, without showing it', () => {
            setupInputs({ 'sa-password': 'Ab1"cdef' });
            assert.throws(() => utils.gatherInputs(), (error: Error) => {
                assert.equal(error.message, 'The sa-password input must not contain a double quote ("), because SQL Server setup can\'t pass it on to the installer that it starts');
                assert.ok(!error.message.includes('Ab1'));
                return true;
            });
            // the password is masked before the error, so nothing that logs the error can show it
            assert.deepEqual(core.setSecret.mock.calls[0].arguments, ['Ab1"cdef']);
        });
        it('rejects a collation with a double quote', () => {
            setupInputs({ 'db-collation': 'SQL_Latin1"General' });
            assert.throws(() => utils.gatherInputs(), { message: 'The db-collation input must not contain a double quote ("), because SQL Server setup can\'t pass it on to the installer that it starts' });
        });
        it('accepts a password with spaces, symbols and a trailing backslash', () => {
            setupInputs({ 'sa-password': 'Str0ng Pa ss%^!\\' });
            assert.equal(utils.gatherInputs().password, 'Str0ng Pa ss%^!\\');
        });
        it('does not mask an empty password', () => {
            setupInputs({ 'sa-password': '' });
            utils.gatherInputs();
            assert.equal(core.setSecret.mock.callCount(), 0);
        });
        describe('with the inputs in action.yml', () => {
            // each input has a different value, so a misspelt or swapped input name changes the result
            const stringInputs: Record<string, string> = {
                'sqlserver-version': 'sql-2019',
                'sa-password': 'An0ther-Passw0rd',
                'db-collation': 'Latin1_General_100_CS_AS_SC_UTF8',
                'native-client-version': '11',
                'odbc-version': '18',
            };
            const multilineInputs: Record<string, string[]> = {
                'install-arguments': ['/SQLTEMPDBFILECOUNT=4', '/SQLTEMPDBFILESIZE=64'],
            };
            const booleanInputs = {
                'wait-for-ready': 'wait',
                'skip-os-check': 'skipOsCheck',
                'install-updates': 'installUpdates',
            } satisfies Record<string, keyof Inputs>;
            beforeEach(() => {
                core.getInput.mock.mockImplementation((name: string) => stringInputs[name] ?? '');
                core.getMultilineInput.mock.mockImplementation((name: string) => multilineInputs[name] ?? []);
                core.getBooleanInput.mock.mockImplementation(() => false);
            });
            it('reads every input in action.yml', () => {
                utils.gatherInputs();
                const names = (fn: { mock: { calls: { arguments: unknown[] }[] } }) => fn.mock.calls.map((c) => c.arguments[0]).sort();
                assert.deepEqual(names(core.getInput), Object.keys(stringInputs).sort());
                assert.deepEqual(names(core.getMultilineInput), Object.keys(multilineInputs).sort());
                assert.deepEqual(names(core.getBooleanInput), Object.keys(booleanInputs).sort());
                assert.deepEqual([
                    ...names(core.getInput),
                    ...names(core.getMultilineInput),
                    ...names(core.getBooleanInput),
                ].sort(), Object.keys(action.inputs).sort());
            });
            it('maps each string input to its field', () => {
                assert.deepEqual(utils.gatherInputs(), {
                    version: '2019',
                    password: 'An0ther-Passw0rd',
                    collation: 'Latin1_General_100_CS_AS_SC_UTF8',
                    installArgs: ['/SQLTEMPDBFILECOUNT=4', '/SQLTEMPDBFILESIZE=64'],
                    wait: false,
                    skipOsCheck: false,
                    nativeClientVersion: '11',
                    odbcVersion: '18',
                    installUpdates: false,
                });
            });
            for (const [name, field] of Object.entries(booleanInputs)) {
                it(`maps ${name} to ${field}`, () => {
                    core.getBooleanInput.mock.mockImplementation((input: string) => input === name);
                    const { wait, skipOsCheck, installUpdates } = utils.gatherInputs();
                    assert.deepEqual({ wait, skipOsCheck, installUpdates }, {
                        wait: false,
                        skipOsCheck: false,
                        installUpdates: false,
                        [field]: true,
                    });
                });
            }
        });
    });
    describe('.downloadTool()', () => {
        it('downloads the tool', async () => {
            const fileName = randomUUID();
            tc.downloadTool.mock.mockImplementation(async () => `C:\\path\\to\\${fileName}`);
            const res = await utils.downloadTool('https://example.com/setup.exe');
            assert.equal(res, `C:\\path\\to\\${fileName}.exe`);
        });
        it('downloads the tool with custom extension', async () => {
            const fileName = randomUUID();
            tc.downloadTool.mock.mockImplementation(async () => `C:\\path\\to\\${fileName}`);
            const res = await utils.downloadTool('https://example.com/setup.exe', '.html');
            assert.equal(res, `C:\\path\\to\\${fileName}.html`);
        });
    });
    describe('.waitForDatabase()', () => {
        it('is ready when the first login succeeds', async () => {
            const res = await utils.waitForDatabase('password', 'MSSQLSERVER');
            assert.deepEqual(res, { status: 'ready', attempts: 1 });
            assert.equal(exec.exec.mock.callCount(), 1);
            assert.equal(delay.mock.callCount(), 0);
            assert.deepEqual(core.info.mock.calls.map((c) => c.arguments[0]), ['Database ready']);
        });
        describe('with another variable and another password in the environment', () => {
            useEnv(() => ({ SETUP_SQLSERVER_TEST: 'kept', SQLCMDPASSWORD: 'other password' }));
            it('passes a login timeout on the command line and the password in the environment', async () => {
                await utils.waitForDatabase('Ab1 cd\\', 'MSSQLSERVER');
                assert.equal(exec.exec.mock.callCount(), 1);
                const call = exec.exec.mock.calls[0];
                assert.equal(call.arguments[0], 'sqlcmd');
                assert.deepEqual(call.arguments[1], ['-S', '(local)', '-U', 'sa', '-l', '5', '-Q', 'SELECT @@VERSION']);
                assert.equal(process.env.SETUP_SQLSERVER_TEST, 'kept');
                assert.deepEqual(call.arguments[2], { ignoreReturnCode: true, env: { ...process.env, SQLCMDPASSWORD: 'Ab1 cd\\' } });
                // only sqlcmd gets the password
                assert.equal(process.env.SQLCMDPASSWORD, 'other password');
            });
        });
        for (const [instanceName, server] of [
            ['MSSQLSERVER', '(local)'],
            ['mssqlserver', '(local)'],
            ['SQL2022', '(local)\\SQL2022'],
        ]) {
            it(`logs in to the instance ${instanceName}`, async () => {
                let call = 0;
                exec.exec.mock.mockImplementation(async () => (++call > 1 ? 0 : 1));
                await utils.waitForDatabase('password', instanceName);
                const servers = exec.exec.mock.calls.map((c) => c.arguments[1] as string[]).map((args) => args[args.indexOf('-S') + 1]);
                assert.deepEqual(servers, [server, server]);
            });
        }
        it('retries with an exponential backoff until the database is ready', async () => {
            let call = 0;
            exec.exec.mock.mockImplementation(async () => (++call >= 3 ? 0 : 1));
            const res = await utils.waitForDatabase('password', 'MSSQLSERVER');
            assert.deepEqual(res, { status: 'ready', attempts: 3 });
            assert.equal(exec.exec.mock.callCount(), 3);
            assert.deepEqual(delay.mock.calls.map((c) => c.arguments[0]), [1000, 2000]);
            assert.deepEqual(core.info.mock.calls.map((c) => c.arguments[0]), ['Database ready after 3 attempts']);
        });
        it('is ready when the last attempt succeeds', async () => {
            let call = 0;
            exec.exec.mock.mockImplementation(async () => (++call >= 6 ? 0 : 1));
            const res = await utils.waitForDatabase('password', 'MSSQLSERVER');
            assert.deepEqual(res, { status: 'ready', attempts: 6 });
            assert.deepEqual(delay.mock.calls.map((c) => c.arguments[0]), [1000, 2000, 4000, 8000, 16000]);
            assert.deepEqual(core.info.mock.calls.map((c) => c.arguments[0]), ['Database ready after 6 attempts']);
        });
        it('gives up after 6 attempts', async () => {
            exec.exec.mock.mockImplementation(async () => 1);
            const res = await utils.waitForDatabase('password', 'MSSQLSERVER');
            assert.deepEqual(res, { status: 'not-ready', attempts: 6 });
            assert.equal(exec.exec.mock.callCount(), 6);
            assert.deepEqual(delay.mock.calls.map((c) => c.arguments[0]), [1000, 2000, 4000, 8000, 16000]);
            assert.equal(core.info.mock.callCount(), 0);
            assert.deepEqual(core.debug.mock.calls.map((c) => c.arguments[0]), [
                'Database not ready, waiting 1 second',
                'Checking database, attempt 2 of 6',
                'Database not ready, waiting 2 seconds',
                'Checking database, attempt 3 of 6',
                'Database not ready, waiting 4 seconds',
                'Checking database, attempt 4 of 6',
                'Database not ready, waiting 8 seconds',
                'Checking database, attempt 5 of 6',
                'Database not ready, waiting 16 seconds',
                'Checking database, attempt 6 of 6',
            ]);
        });
        it('matches the wait-for-ready description', async () => {
            exec.exec.mock.mockImplementation(async () => 1);
            const res = await utils.waitForDatabase('password', 'MSSQLSERVER');
            assert.equal(res.status, 'not-ready');
            const { attempts } = res as { attempts: number };
            const waits = delay.mock.calls.map((c) => c.arguments[0] / 1000);
            const description = String((action.inputs['wait-for-ready'] as { description: string }).description);
            assert.ok(description.includes(`up to ${attempts} times`), description);
            assert.ok(description.includes(`${waits.slice(0, -1).join(', ')} and ${waits.at(-1)} seconds`), description);
        });
        it('is unavailable when sqlcmd cannot run', async () => {
            exec.exec.mock.mockImplementation(async () => {
                throw new Error('Unable to locate executable file: sqlcmd.');
            });
            const res = await utils.waitForDatabase('password', 'MSSQLSERVER');
            assert.deepEqual(res, { status: 'unavailable', reason: 'Unable to locate executable file: sqlcmd.' });
            assert.equal(exec.exec.mock.callCount(), 1);
            assert.equal(delay.mock.callCount(), 0);
            assert.equal(core.info.mock.callCount(), 0);
        });
        it('stops retrying when sqlcmd stops running', async () => {
            let call = 0;
            exec.exec.mock.mockImplementation(async () => {
                if (++call > 1) {
                    throw 'spawn failed';
                }
                return 1;
            });
            const res = await utils.waitForDatabase('password', 'MSSQLSERVER');
            assert.deepEqual(res, { status: 'unavailable', reason: 'spawn failed' });
            assert.equal(exec.exec.mock.callCount(), 2);
            assert.deepEqual(delay.mock.calls.map((c) => c.arguments[0]), [1000]);
        });
    });
    describe('.downloadBoxInstaller()', () => {
        it('returns a path to an exe', async () => {
            const res = await utils.downloadBoxInstaller({
                exeUrl: 'https://example.com/installer.exe',
                boxUrl: 'https://example.com/installer.box',
                version: '2022',
            });
            assert.match(res, /^C:\\tools\\[a-f0-9-]*\\setup\.exe$/);
        });
        it('extracts into an isolated directory before caching', async () => {
            tc.downloadTool.mock.mockImplementation(async () => 'C:\\runner temp\\installer');
            tc.cacheDir.mock.mockImplementation(async () => 'C:\\tools\\sqlserver\\2022');
            const res = await utils.downloadBoxInstaller({
                exeUrl: 'https://example.com/installer.exe',
                boxUrl: 'https://example.com/installer.box',
                version: '2022',
            });
            assert.equal(res, 'C:\\tools\\sqlserver\\2022\\setup.exe');
            assert.deepEqual(mkdtemp.mock.calls[0].arguments, ['C:\\runner temp\\sqlserver-setup-']);
            assert.deepEqual(exec.exec.mock.calls[0].arguments, [
                '"C:\\runner temp\\installer.exe"',
                ['/qs', '/x:"C:\\runner temp\\sqlserver-setup-unique"'],
                { cwd: 'C:\\runner temp', windowsVerbatimArguments: true },
            ]);
            assert.deepEqual(readdir.mock.calls[0].arguments, ['C:\\runner temp\\sqlserver-setup-unique']);
            assert.deepEqual(tc.cacheDir.mock.calls[0].arguments, [
                'C:\\runner temp\\sqlserver-setup-unique',
                'sqlserver',
                toCacheVersion('2022', ['https://example.com/installer.exe', 'https://example.com/installer.box']),
                undefined,
            ]);
        });
        it('fails without caching if extraction does not produce setup.exe', async () => {
            tc.downloadTool.mock.mockImplementation(async () => 'C:\\runner temp\\installer');
            readdir.mock.mockImplementation(async () => ['readme.txt']);
            await assert.rejects(() => utils.downloadBoxInstaller({
                exeUrl: 'https://example.com/installer.exe',
                boxUrl: 'https://example.com/installer.box',
                version: '2022',
            }), { message: 'Extracting the SQL Server 2022 installer did not produce setup.exe in C:\\runner temp\\sqlserver-setup-unique (found: readme.txt)' });
            assert.equal(tc.cacheDir.mock.callCount(), 0);
        });
        it('accepts an extracted SETUP.EXE regardless of case', async () => {
            readdir.mock.mockImplementation(async () => ['SETUP.EXE']);
            const res = await utils.downloadBoxInstaller({
                exeUrl: 'https://example.com/installer.exe',
                boxUrl: 'https://example.com/installer.box',
                version: '2022',
            });
            assert.match(res, /^C:\\tools\\[a-f0-9-]*\\setup\.exe$/);
            assert.equal(tc.cacheDir.mock.callCount(), 1);
        });
        it('throws if no boxUrl', async () => {
            await assert.rejects(() => utils.downloadBoxInstaller({
                exeUrl: 'https://example.com/installer.exe',
                version: '2016',
            }), { message: 'No boxUrl provided' });
        });
        it('throws if no exeUrl', async () => {
            await assert.rejects(() => utils.downloadBoxInstaller({
                boxUrl: 'https://example.com/installer.box',
                version: '2022',
            }), { message: 'No exeUrl provided' });
            assert.equal(tc.downloadTool.mock.callCount(), 0);
        });
        it('calculates digests in debug mode', async () => {
            core.isDebug.mock.mockImplementation(() => true);
            const res = await utils.downloadBoxInstaller({
                exeUrl: 'https://example.com/installer.exe',
                boxUrl: 'https://example.com/installer.box',
                version: '2022',
            });
            const calls = core.debug.mock.calls.filter((c) => String(c.arguments[0]).startsWith('Got setup file'));
            assert.match(res, /^C:\\tools\\[a-f0-9-]*\\setup\.exe$/);
            assert.equal(calls.length, 2);
            assert.match(String(calls[0].arguments[0]), /^Got setup file \(exe\) with hash SHA256=/);
            assert.match(String(calls[1].arguments[0]), /^Got setup file \(box\) with hash SHA256=/);
        });
    });
    describe('.downloadExeInstaller()', () => {
        it('returns a path to an exe', async () => {
            const res = await utils.downloadExeInstaller({
                exeUrl: 'https://example.com/installer.exe',
                version: '2022',
            });
            assert.match(res, /^C:\\tools\\[a-f0-9-]*\\setup\.exe$/);
            assert.deepEqual(tc.cacheFile.mock.calls[0].arguments.slice(1), ['setup.exe', 'sqlserver', toCacheVersion('2022', ['https://example.com/installer.exe']), undefined]);
        });
        it('throws if boxUrl', async () => {
            await assert.rejects(() => utils.downloadExeInstaller({
                exeUrl: 'https://example.com/installer.exe',
                boxUrl: 'https://example.com/installer.box',
                version: '2016',
            }), { message: 'Version requires box installer' });
        });
        it('throws if no exeUrl', async () => {
            await assert.rejects(() => utils.downloadExeInstaller({
                version: '2022',
            }), { message: 'No exeUrl provided' });
            assert.equal(tc.downloadTool.mock.callCount(), 0);
        });
        it('calculates digests in debug mode', async () => {
            core.isDebug.mock.mockImplementation(() => true);
            const res = await utils.downloadExeInstaller({
                exeUrl: 'https://example.com/installer.exe',
                version: '2022',
            });
            const calls = core.debug.mock.calls.filter((c) => String(c.arguments[0]).startsWith('Got setup file'));
            assert.equal(calls.length, 1);
            assert.match(String(calls[0].arguments[0]), /^Got setup file \(exe\) with hash SHA256=/);
            assert.match(res, /^C:\\tools\\[a-f0-9-]*\\setup\.exe$/);
        });
    });
    describe('.downloadSseiInstaller()', () => {
        beforeEach(() => {
            tc.downloadTool.mock.mockImplementation(async () => `C:\\tmp\\${randomUUID()}.exe`);
            readdir.mock.mockImplementation(mediaFiles(['SQLServer2025-x64-ENU.exe', 'SQLServer2025-x64-ENU.box']));
        });
        it('returns a path to an exe', async () => {
            const res = await utils.downloadSseiInstaller({
                sseiUrl: 'https://example.com/ssei.exe',
                version: '2025',
            });
            assert.match(res, /^C:\\tools\\[a-f0-9-]*\\setup\.exe$/);
        });
        it('downloads into an isolated directory and quotes media paths with spaces', async () => {
            tc.downloadTool.mock.mockImplementation(async () => 'C:\\runner temp\\bootstrapper');
            tc.cacheDir.mock.mockImplementation(async () => 'C:\\tools\\sqlserver\\2025');
            const res = await utils.downloadSseiInstaller({
                sseiUrl: 'https://example.com/ssei.exe',
                version: '2025',
            });
            assert.equal(res, 'C:\\tools\\sqlserver\\2025\\setup.exe');
            assert.deepEqual(mkdtemp.mock.calls.map((c) => c.arguments), [
                ['C:\\runner temp\\sqlserver-media-'],
                ['C:\\runner temp\\sqlserver-media-unique\\sqlserver-setup-'],
            ]);
            assert.deepEqual(exec.exec.mock.calls[0].arguments, [
                '"C:\\runner temp\\bootstrapper.exe"',
                [
                    '/Action=Download',
                    '/MediaPath="C:\\runner temp\\sqlserver-media-unique"',
                    '/MediaType=CAB',
                    '/Quiet',
                    '/Language=en-US',
                ],
                { windowsVerbatimArguments: true },
            ]);
            assert.deepEqual(readdir.mock.calls[0].arguments, ['C:\\runner temp\\sqlserver-media-unique']);
            assert.deepEqual(exec.exec.mock.calls[1].arguments, [
                '"C:\\runner temp\\sqlserver-media-unique\\SQLServer2025-x64-ENU.exe"',
                ['/qs', '/x:"C:\\runner temp\\sqlserver-media-unique\\sqlserver-setup-unique"'],
                { cwd: 'C:\\runner temp\\sqlserver-media-unique', windowsVerbatimArguments: true },
            ]);
            assert.deepEqual(readdir.mock.calls[1].arguments, ['C:\\runner temp\\sqlserver-media-unique\\sqlserver-setup-unique']);
            assert.deepEqual(tc.cacheDir.mock.calls[0].arguments, [
                'C:\\runner temp\\sqlserver-media-unique\\sqlserver-setup-unique',
                'sqlserver',
                toCacheVersion('2025', ['https://example.com/ssei.exe']),
                undefined,
            ]);
        });
        it('recognizes uppercase executable extensions', async () => {
            readdir.mock.mockImplementation(mediaFiles(['SQLServer2025-x64-ENU.EXE']));
            await utils.downloadSseiInstaller({ sseiUrl: 'https://example.com/ssei.exe', version: '2025' });
            assert.equal(exec.exec.mock.calls[1].arguments[0], '"C:\\tmp\\sqlserver-media-unique\\SQLServer2025-x64-ENU.EXE"');
        });
        it('rejects ambiguous installer media without extracting or caching it', async () => {
            readdir.mock.mockImplementation(mediaFiles(['first.exe', 'second.exe']));
            await assert.rejects(() => utils.downloadSseiInstaller({
                sseiUrl: 'https://example.com/ssei.exe', version: '2025',
            }), { message: 'SSEI bootstrapper produced multiple installer exes: first.exe, second.exe' });
            assert.equal(exec.exec.mock.callCount(), 1);
            assert.equal(tc.cacheDir.mock.callCount(), 0);
        });
        it('propagates bootstrapper errors without extracting or caching media', async () => {
            exec.exec.mock.mockImplementation(async () => { throw new Error('Download failed'); });
            await assert.rejects(() => utils.downloadSseiInstaller({
                sseiUrl: 'https://example.com/ssei.exe', version: '2025',
            }), { message: 'Download failed' });
            assert.equal(readdir.mock.callCount(), 0);
            assert.equal(tc.cacheDir.mock.callCount(), 0);
        });
        it('propagates extraction errors without caching incomplete media', async () => {
            exec.exec.mock.mockImplementationOnce(async () => { throw new Error('Extraction failed'); }, 1);
            await assert.rejects(() => utils.downloadSseiInstaller({
                sseiUrl: 'https://example.com/ssei.exe', version: '2025',
            }), { message: 'Extraction failed' });
            assert.equal(exec.exec.mock.callCount(), 2);
            assert.equal(tc.cacheDir.mock.callCount(), 0);
        });
        it('throws if no sseiUrl', async () => {
            await assert.rejects(() => utils.downloadSseiInstaller({
                version: '2025',
            }), { message: 'No sseiUrl provided' });
        });
        for (const [files, found] of [
            [['readme.txt', 'data.cab'], 'readme.txt, data.cab'],
            [[], 'no files'],
        ] as const) {
            it(`throws if no exe found after download (found: ${found})`, async () => {
                readdir.mock.mockImplementation(mediaFiles([...files]));
                await assert.rejects(() => utils.downloadSseiInstaller({
                    sseiUrl: 'https://example.com/ssei.exe',
                    version: '2025',
                }), { message: `SSEI bootstrapper did not produce an installer exe in C:\\tmp\\sqlserver-media-unique (found: ${found})` });
                assert.equal(tc.cacheDir.mock.callCount(), 0);
            });
        }
        it('calculates digests in debug mode', async () => {
            core.isDebug.mock.mockImplementation(() => true);
            const res = await utils.downloadSseiInstaller({
                sseiUrl: 'https://example.com/ssei.exe',
                version: '2025',
            });
            const calls = core.debug.mock.calls.filter((c) => String(c.arguments[0]).startsWith('Got SSEI bootstrapper'));
            assert.equal(calls.length, 1);
            assert.match(String(calls[0].arguments[0]), /^Got SSEI bootstrapper with hash SHA256=/);
            assert.match(res, /^C:\\tools\\[a-f0-9-]*\\setup\.exe$/);
        });
    });
    describe('.downloadUpdateInstaller()', () => {
        const config = {
            version: '2022',
            updateUrl: 'https://www.microsoft.com/en-us/download/details.aspx?id=105013',
        };
        const updateUrl = 'https://download.microsoft.com/download/a89001cb-9c99-48d3-9f14-ded054b35fe4/SQLServer2022-KB5104824-x64.exe';
        function metadata(files: unknown, error = '') {
            return `<script>window.__DLCDetails__=${JSON.stringify({
                dlcDetailsView: {
                    error,
                    downloadTitle: 'SQL Server 2022',
                    downloadDescription: 'Cumulative Update Package 27 for SQL Server 2022 - KB5104824',
                    downloadFile: files,
                },
            })};</script>`;
        }
        // a proxy set on the machine that runs the tests must not change them
        useEnv(() => ({
            https_proxy: undefined, HTTPS_PROXY: undefined, http_proxy: undefined, HTTP_PROXY: undefined,
            no_proxy: undefined, NO_PROXY: undefined,
        }));
        beforeEach(() => {
            fetchResponse.ok = true;
            fetchResponse.status = 200;
            fetchResponse.text.mock.mockImplementation(async () => '<a href="https://download.microsoft.com/update.exe">');
            pageResponse.body.mock.mockImplementation(async () => `<a href="${updateUrl}">download</a>`);
        });
        it('fetches the page with fetch when no proxy applies', async () => {
            const timeout = mock.method(AbortSignal, 'timeout');
            try {
                await utils.downloadUpdateInstaller(config);
            } finally {
                timeout.mock.restore();
            }
            assert.equal(fetchMock.mock.callCount(), 1);
            const [url, options] = fetchMock.mock.calls[0].arguments as unknown as [string, RequestInit];
            assert.equal(url, config.updateUrl);
            assert.deepEqual(timeout.mock.calls.map((c) => c.arguments), [[30000]]);
            assert.equal(options.signal, timeout.mock.calls[0].result);
            assert.equal(httpClients.length, 0);
            assert.equal(core.info.mock.calls.some((c) => String(c.arguments[0]).includes('proxy')), false);
        });
        describe('with a proxy', () => {
            useEnv(() => ({ HTTPS_PROXY: 'http://proxy.example:8080' }));
            it('fetches the page with @actions/http-client', async () => {
                await utils.downloadUpdateInstaller(config);
                assert.deepEqual(httpClients, [['setup-sqlserver', [], { socketTimeout: 30000, allowRedirects: false }]]);
                assert.deepEqual(httpGet.mock.calls.map((c) => c.arguments), [[config.updateUrl]]);
                assert.equal(httpDispose.mock.callCount(), 1);
                assert.equal(fetchMock.mock.callCount(), 0);
                assert.equal(tc.downloadTool.mock.calls[0].arguments[0], updateUrl);
                assert.ok(core.info.mock.calls.some((c) => c.arguments[0] === 'Fetching the cumulative update page through the proxy proxy.example:8080'));
            });
            it('retries HTTP errors, says how to fetch the page directly, and disposes the client', async () => {
                pageResponse.statusCode = 403;
                await assert.rejects(() => utils.downloadUpdateInstaller(config), {
                    message: `Unable to fetch cumulative update page ${config.updateUrl} after 3 attempt(s): HTTP 403. The request went through the proxy proxy.example:8080. To fetch the page directly, set NO_PROXY=www.microsoft.com on the setup-sqlserver step`,
                });
                assert.equal(httpGet.mock.callCount(), 3);
                assert.deepEqual(delay.mock.calls.map((call) => call.arguments[0]), [5000, 10000]);
                assert.equal(httpClients.length, 1);
                assert.equal(httpDispose.mock.callCount(), 1);
                // fetch doesn't use the proxy settings by default, so it must not be used
                assert.equal(fetchMock.mock.callCount(), 0);
            });
            for (const error of [Object.assign(new Error('read ECONNRESET'), { code: 'ECONNRESET' }), new Error('Request timeout: /en-us/download/details.aspx?id=105013')]) {
                it(`retries a failed request: ${error.message}`, async () => {
                    httpGet.mock.mockImplementationOnce(async () => { throw error; });
                    await utils.downloadUpdateInstaller(config);
                    assert.equal(httpGet.mock.callCount(), 2);
                    assert.ok(core.info.mock.calls.some((call) => call.arguments[0] === `Cumulative update page fetch failed (${error.message}); retrying (2/3)`));
                });
            }
            it('retries when the connection closes before the end of the body', async () => {
                pageResponse.body.mock.mockImplementationOnce(async () => { throw new Error('aborted'); });
                await utils.downloadUpdateInstaller(config);
                assert.equal(httpGet.mock.callCount(), 2);
            });
            it('fails a page body that stalls, and retries', { timeout: 10_000 }, async () => {
                mock.timers.enable({ apis: ['setTimeout'] });
                try {
                    httpGet.mock.mockImplementation(async () => ({ message: Object.assign(new Readable({ read() {} }), { statusCode: 200, headers: {} }) }));
                    let settled = false;
                    const result = utils.downloadUpdateInstaller(config).finally(() => {
                        settled = true;
                    });
                    result.catch(() => {});
                    const flush = async () => {
                        for (let i = 0; i < 5; i++) {
                            await new Promise((resolve) => setImmediate(resolve));
                        }
                    };
                    // the body can take up to 30 seconds
                    await flush();
                    mock.timers.tick(29_999);
                    await flush();
                    assert.equal(httpGet.mock.callCount(), 1);
                    mock.timers.tick(1);
                    await flush();
                    assert.equal(httpGet.mock.callCount(), 2);
                    // the other attempts time out in the same way; the delays between attempts are mocked out
                    for (let tick = 0; tick < 20 && !settled; tick++) {
                        await new Promise((resolve) => setImmediate(resolve));
                        mock.timers.tick(30_000);
                    }
                    await assert.rejects(result, {
                        message: `Unable to fetch cumulative update page ${config.updateUrl} after 3 attempt(s): Request timeout: ${config.updateUrl}. The request went through the proxy proxy.example:8080. To fetch the page directly, set NO_PROXY=www.microsoft.com on the setup-sqlserver step`,
                    });
                    assert.equal(httpGet.mock.callCount(), 3);
                } finally {
                    mock.timers.reset();
                }
            });
            for (const proxy of ['http://user:secret@proxy.example:8080', 'http://us/er:secret@proxy.example:8080']) {
                it(`does not name a proxy with credentials: ${proxy}`, async () => {
                    process.env.HTTPS_PROXY = proxy;
                    pageResponse.statusCode = 503;
                    await assert.rejects(() => utils.downloadUpdateInstaller(config), /\. The request went through the proxy\. To fetch the page directly, set NO_PROXY=www\.microsoft\.com on the setup-sqlserver step$/);
                    assert.ok(core.info.mock.calls.some((c) => c.arguments[0] === 'Fetching the cumulative update page through the proxy'));
                    const logged = [core.info, core.debug, core.warning, core.notice].flatMap((fn) => fn.mock.calls.map((c) => String(c.arguments[0])));
                    assert.equal(logged.some((line) => /secret|\bus\b|user/.test(line)), false);
                });
            }
            for (const status of [199, 304, 404, 429, 500]) {
                it(`retries HTTP ${status}`, async () => {
                    httpGet.mock.mockImplementationOnce(async () => ({ message: pageMessage(status, pageResponse.body) }));
                    await utils.downloadUpdateInstaller(config);
                    assert.equal(httpGet.mock.callCount(), 2);
                    assert.ok(core.info.mock.calls.some((call) => call.arguments[0] === `Cumulative update page fetch failed (HTTP ${status}); retrying (2/3)`));
                });
            }
            it('follows a relative redirect', async () => {
                httpGet.mock.mockImplementationOnce(async () => ({ message: pageMessage(302, async () => 'moved', { location: '/en-us/download/details.aspx?id=2' }) }));
                await utils.downloadUpdateInstaller(config);
                assert.deepEqual(httpGet.mock.calls.map((c) => c.arguments), [
                    [config.updateUrl],
                    ['https://www.microsoft.com/en-us/download/details.aspx?id=2'],
                ]);
                assert.equal(tc.downloadTool.mock.calls[0].arguments[0], updateUrl);
            });
            it('does not follow a redirect from https to http', async () => {
                httpGet.mock.mockImplementation(async () => ({ message: pageMessage(301, async () => '', { location: 'http://www.microsoft.com/page' }) }));
                await assert.rejects(() => utils.downloadUpdateInstaller(config), /after 3 attempt\(s\): Redirect from HTTPS to http: isn't allowed\./);
                assert.equal(httpGet.mock.callCount(), 3);
            });
            it('stops after 20 redirects', async () => {
                httpGet.mock.mockImplementation(async () => ({ message: pageMessage(302, async () => '', { location: config.updateUrl }) }));
                await assert.rejects(() => utils.downloadUpdateInstaller(config), /after 3 attempt\(s\): More than 20 redirects\./);
                assert.equal(httpGet.mock.callCount(), 3 * 21);
            });
            for (const [value, host] of [['10.0.0.1:3128', '10.0.0.1:3128'], ['proxy.corp', 'proxy.corp']]) {
                it(`uses a proxy value without a scheme that http-client uses: ${value}`, async () => {
                    // http-client can't read these as URLs, so it adds http:// to them
                    process.env.HTTPS_PROXY = value;
                    await utils.downloadUpdateInstaller(config);
                    assert.equal(fetchMock.mock.callCount(), 0);
                    assert.equal(httpClients.length, 1);
                    assert.ok(core.info.mock.calls.some((c) => c.arguments[0] === `Fetching the cumulative update page through the proxy ${host}`));
                });
            }
            it('uses fetch for a proxy value that http-client does not use', async () => {
                // http-client reads this as a URL with the scheme "proxy.corp:" and no host, and so goes direct
                process.env.HTTPS_PROXY = 'proxy.corp:8080';
                await utils.downloadUpdateInstaller(config);
                assert.equal(fetchMock.mock.callCount(), 1);
                assert.equal(httpClients.length, 0);
                assert.equal(core.info.mock.calls.some((c) => String(c.arguments[0]).includes('through the proxy')), false);
            });
            // the README says which NO_PROXY values bypass the proxy for the page
            for (const [noProxy, bypass] of [
                ['www.microsoft.com', true],
                ['.microsoft.com', true],
                ['microsoft.com', true],
                ['*.microsoft.com', false],
            ] as const) {
                it(`${bypass ? 'uses fetch' : 'still uses the proxy'} with NO_PROXY=${noProxy}`, async () => {
                    process.env.NO_PROXY = noProxy;
                    await utils.downloadUpdateInstaller(config);
                    assert.equal(fetchMock.mock.callCount(), bypass ? 1 : 0);
                    assert.equal(httpClients.length, bypass ? 0 : 1);
                });
            }
        });
        it('returns a path to an exe', async () => {
            const res = await utils.downloadUpdateInstaller({
                exeUrl: 'https://example.com/installer.exe',
                version: '2022',
                updateUrl: 'https://example.com/where-are-updates.html',
            });
            assert.match(res, /^C:\\tools\\[a-f0-9-]*\\sqlupdate\.exe$/);
            assert.deepEqual(tc.cacheFile.mock.calls[0].arguments.slice(1), ['sqlupdate.exe', 'sqlupdate', toCacheVersion('2022', ['https://example.com/where-are-updates.html']), undefined]);
        });
        it('throws if no update url', async () => {
            await assert.rejects(() => utils.downloadUpdateInstaller({
                exeUrl: 'https://example.com/installer.exe',
                boxUrl: 'https://example.com/installer.box',
                version: '2016',
            }), { message: 'No update url provided' });
        });
        it('calculates digests in debug mode', async () => {
            core.isDebug.mock.mockImplementation(() => true);
            const res = await utils.downloadUpdateInstaller({
                exeUrl: 'https://example.com/installer.exe',
                version: '2022',
                updateUrl: 'https://example.com/where-are-updates.html',
            });
            const calls = core.debug.mock.calls.filter((c) => String(c.arguments[0]).startsWith('Got update file'));
            assert.equal(calls.length, 1);
            assert.match(String(calls[0].arguments[0]), /^Got update file with hash SHA256=/);
            assert.match(res, /^C:\\tools\\[a-f0-9-]*\\sqlupdate\.exe$/);
        });
        it('uses an .exe url directly', async () => {
            const directUrl = 'https://download.microsoft.com/download/a/7/7/a77b5753-8fe7-4804-bfc5-591d9a626c98/SQLServer2016SP3-KB5003279-x64-ENU.exe';
            const res = await utils.downloadUpdateInstaller({
                exeUrl: 'https://example.com/installer.exe',
                version: '2016',
                updateUrl: directUrl,
            });
            assert.match(res, /^C:\\tools\\[a-f0-9-]*\\sqlupdate\.exe$/);
            assert.equal(fetchMock.mock.callCount(), 0);
            assert.equal(tc.downloadTool.mock.calls[0].arguments[0], directUrl);
        });
        it('resolves current Microsoft download metadata without executing JavaScript', async () => {
            const body = metadata([{
                name: 'SQLServer2022-KB5104824-x64.exe', url: updateUrl, version: '16.0.4295.3',
            }]) + '<script>throw new Error("must not execute");</script>';
            assert.equal(/\s+href\s*=\s*["'](https:\/\/download\.microsoft\.com\/.*\.exe)['"]/.test(body), false);
            fetchResponse.text.mock.mockImplementation(async () => body);
            const res = await utils.downloadUpdateInstaller(config);
            assert.match(res, /\\sqlupdate\.exe$/);
            assert.equal(tc.downloadTool.mock.calls[0].arguments[0], updateUrl);
        });
        it('supports Microsoft pages containing both metadata and a legacy link', async () => {
            fetchResponse.text.mock.mockImplementation(async () => metadata([{
                name: 'SQLServer2022-KB5104824-x64.exe', url: updateUrl, version: '16.0.4295.3',
            }]) + `<a href="${updateUrl}">download</a>`);
            await utils.downloadUpdateInstaller(config);
            assert.equal(tc.downloadTool.mock.callCount(), 1);
            assert.equal(tc.downloadTool.mock.calls[0].arguments[0], updateUrl);
        });
        it('supports escaped JSON URLs and ignores unrelated files and links', async () => {
            fetchResponse.text.mock.mockImplementation(async () => metadata([
                null, {}, { url: 42 }, { url: 'https://download.microsoft.com/readme.txt' },
                { url: updateUrl }, { url: updateUrl },
            ]).replaceAll('https://', 'https:\\/\\/') + '<a href="https://download.microsoft.com/unrelated.exe">link</a>');
            await utils.downloadUpdateInstaller(config);
            assert.equal(tc.downloadTool.mock.calls[0].arguments[0], updateUrl);
        });
        it('supports legacy anchors without capturing adjacent attributes or links', async () => {
            fetchResponse.text.mock.mockImplementation(async () =>
                `<A class="download" HREF = '${updateUrl}' data-file="another.exe">download</A> <a href="https://example.com/other.exe">other</a>`);
            await utils.downloadUpdateInstaller(config);
            assert.equal(tc.downloadTool.mock.calls[0].arguments[0], updateUrl);
        });
        for (const body of [
            '', '<a href="https://example.com/update.exe">',
            '<a href="http://download.microsoft.com/update.exe">',
            '<a href="https://download.microsoft.com.evil.example/update.exe">',
            '<a href="https://download.microsoft.com@evil.example/update.exe">',
            '<a href="https://download.microsoft.com/update.exe.txt">',
            '<script>const url = "https://download.microsoft.com/update.exe";</script>',
            metadata([{ url: 'https://example.com/update.exe' }]),
        ]) {
            it(`rejects missing or invalid installer URLs: ${body}`, async () => {
                fetchResponse.text.mock.mockImplementation(async () => body);
                await assert.rejects(() => utils.downloadUpdateInstaller(config), /No HTTPS .* installer found/);
                assert.equal(fetchMock.mock.callCount(), 1);
                assert.equal(tc.downloadTool.mock.callCount(), 0);
                assert.equal(tc.cacheFile.mock.callCount(), 0);
                assert.equal(core.warning.mock.callCount(), 0);
                assert.ok(core.debug.mock.calls.some((call) => call.arguments[0] === body));
            });
        }
        for (const body of [
            '<script>window.__DLCDetails__={invalid};</script>',
            '<script>window.__DLCDetails__={"dlcDetailsView":</script>',
            '<script>window.__DLCDetails__=null;</script>',
            '<script>window.__DLCDetails__=[];</script>',
            '<script>window.__DLCDetails__={"dlcDetailsView":null};</script>',
            '<script>window.__DLCDetails__={"renamedDetailsView":{}};</script>',
            '<script>window.__DLCDetails__={"dlcDetailsView":{"renamedDownloadFile":[]}};</script>',
            metadata({ url: updateUrl }),
        ]) {
            it(`falls back to legacy links when metadata is malformed: ${body}`, async () => {
                fetchResponse.text.mock.mockImplementation(async () => body + `<a href="${updateUrl}">download</a>`);
                await utils.downloadUpdateInstaller(config);
                assert.equal(tc.downloadTool.mock.calls[0].arguments[0], updateUrl);
                assert.ok(core.debug.mock.calls.some((call) => String(call.arguments[0]).startsWith('Unable to use cumulative update metadata: ')));
                assert.equal(core.warning.mock.callCount(), 0);
            });
            it(`includes metadata problems when no legacy link exists: ${body}`, async () => {
                fetchResponse.text.mock.mockImplementation(async () => body);
                await assert.rejects(() => utils.downloadUpdateInstaller(config), /No HTTPS .* installer found.* Metadata problems: .+/);
                assert.equal(fetchMock.mock.callCount(), 1);
                assert.equal(tc.downloadTool.mock.callCount(), 0);
                assert.ok(core.debug.mock.calls.some((call) => call.arguments[0] === body));
            });
        }
        it('falls back to legacy links when metadata contains no usable installer', async () => {
            fetchResponse.text.mock.mockImplementation(async () => metadata([{ url: 'https://example.com/untrusted.exe' }]) + `<a href="${updateUrl}">download</a>`);
            await utils.downloadUpdateInstaller(config);
            assert.equal(tc.downloadTool.mock.calls[0].arguments[0], updateUrl);
        });
        for (const [files, problem] of [
            [[{ url: 'https://example.com/untrusted.exe' }, { url: 'https://example.com/untrusted.exe' }, { url: '' }, { url: 42 }], 'File list has no HTTPS download.microsoft.com .exe installer (found: https://example.com/untrusted.exe)'],
            [[], 'File list has no HTTPS download.microsoft.com .exe installer'],
        ] as const) {
            it(`names metadata without a usable installer when no legacy link exists: ${problem}`, async () => {
                fetchResponse.text.mock.mockImplementation(async () => metadata(files));
                await assert.rejects(() => utils.downloadUpdateInstaller(config), {
                    message: `No HTTPS download.microsoft.com .exe cumulative update installer found in Microsoft download page. Metadata problems: ${problem}`,
                });
                assert.ok(core.debug.mock.calls.some((call) => call.arguments[0] === `Unable to use cumulative update metadata: ${problem}`));
            });
        }
        it('uses valid metadata after an unusable metadata script', async () => {
            fetchResponse.text.mock.mockImplementation(async () => '<script>window.__DLCDetails__={invalid};</script>' + metadata([{ url: updateUrl }]));
            await utils.downloadUpdateInstaller(config);
            assert.equal(tc.downloadTool.mock.calls[0].arguments[0], updateUrl);
        });
        it('includes the Microsoft metadata error when no installer is found', async () => {
            const body = metadata([], 'Download temporarily unavailable');
            fetchResponse.text.mock.mockImplementation(async () => body);
            await assert.rejects(() => utils.downloadUpdateInstaller(config), /No HTTPS .* installer found.* Microsoft download page error: Download temporarily unavailable/);
            assert.ok(core.debug.mock.calls.some((call) => call.arguments[0] === 'Microsoft download page error: Download temporarily unavailable'));
            assert.ok(core.debug.mock.calls.some((call) => call.arguments[0] === body));
        });
        it('can use a legacy link despite a Microsoft metadata error', async () => {
            fetchResponse.text.mock.mockImplementation(async () => metadata([], 'Metadata unavailable') + `<a href="${updateUrl}">download</a>`);
            await utils.downloadUpdateInstaller(config);
            assert.equal(tc.downloadTool.mock.calls[0].arguments[0], updateUrl);
            assert.equal(core.warning.mock.callCount(), 0);
        });
        for (const body of [
            metadata([{ url: updateUrl }, { url: 'https://download.microsoft.com/another.exe' }]),
            `<a href="${updateUrl}">one</a><a href="https://download.microsoft.com/another.exe">two</a>`,
        ]) {
            it(`rejects ambiguous installer files: ${body}`, async () => {
                fetchResponse.text.mock.mockImplementation(async () => body);
                await assert.rejects(() => utils.downloadUpdateInstaller(config), /Multiple cumulative update installers/);
                assert.equal(tc.downloadTool.mock.callCount(), 0);
                assert.ok(core.debug.mock.calls.some((call) => call.arguments[0] === body));
            });
        }
        for (const status of [403, 404]) {
            it(`fails explicitly after retrying HTTP ${status}`, async () => {
                fetchResponse.ok = false;
                fetchResponse.status = status;
                await assert.rejects(() => utils.downloadUpdateInstaller(config), new RegExp(`after 3 attempt\\(s\\): HTTP ${status}`));
                assert.equal(fetchMock.mock.callCount(), 3);
                assert.deepEqual(delay.mock.calls.map((call) => call.arguments[0]), [5000, 10000]);
                assert.equal(tc.downloadTool.mock.callCount(), 0);
                assert.equal(core.warning.mock.callCount(), 0);
            });
        }
        for (const status of [301, 400, 401, 403, 404, 408, 429, 500, 503]) {
            it(`retries transient HTTP ${status}`, async () => {
                fetchMock.mock.mockImplementationOnce(async () => ({ ...fetchResponse, ok: false, status }));
                await utils.downloadUpdateInstaller(config);
                assert.equal(fetchMock.mock.callCount(), 2);
                assert.equal(delay.mock.calls[0].arguments[0], 5000);
                assert.ok(core.info.mock.calls.some((call) => call.arguments[0] === `Cumulative update page fetch failed (HTTP ${status}); retrying (2/3)`));
                assert.equal(core.warning.mock.callCount(), 0);
            });
        }
        for (const error of [new TypeError('fetch failed'), new DOMException('timed out', 'TimeoutError')]) {
            it(`retries transient ${error.name}`, async () => {
                fetchMock.mock.mockImplementationOnce(async () => { throw error; });
                await utils.downloadUpdateInstaller(config);
                assert.equal(fetchMock.mock.callCount(), 2);
                assert.ok(core.info.mock.calls.some((call) => String(call.arguments[0]).includes('retrying (2/3)')));
                assert.equal(core.warning.mock.callCount(), 0);
            });
        }
        it('retries a transient response body failure', async () => {
            fetchResponse.text.mock.mockImplementationOnce(async () => { throw new TypeError('terminated'); });
            await utils.downloadUpdateInstaller(config);
            assert.equal(fetchMock.mock.callCount(), 2);
        });
        it('retries other errors', async () => {
            fetchMock.mock.mockImplementationOnce(async () => { throw new Error('unexpected error'); });
            await utils.downloadUpdateInstaller(config);
            assert.equal(fetchMock.mock.callCount(), 2);
        });
        it('fails after three unsuccessful HTTP attempts', async () => {
            fetchResponse.ok = false;
            fetchResponse.status = 503;
            await assert.rejects(() => utils.downloadUpdateInstaller(config), /after 3 attempt\(s\): HTTP 503/);
            assert.equal(fetchMock.mock.callCount(), 3);
            assert.deepEqual(delay.mock.calls.map((call) => call.arguments[0]), [5000, 10000]);
            assert.equal(core.info.mock.callCount(), 2);
            assert.equal(core.warning.mock.callCount(), 0);
            assert.equal(tc.downloadTool.mock.callCount(), 0);
        });
        it('fails after three unsuccessful network attempts', async () => {
            fetchMock.mock.mockImplementation(async () => { throw new TypeError('fetch failed'); });
            await assert.rejects(() => utils.downloadUpdateInstaller(config), /after 3 attempt\(s\): fetch failed/);
            assert.equal(fetchMock.mock.callCount(), 3);
            assert.equal(tc.cacheFile.mock.callCount(), 0);
        });
        for (const [cause, detail] of [
            [new Error('connection reset'), 'connection reset'],
            [{ code: 'ENOTFOUND' }, 'ENOTFOUND'],
            [{ message: 'other side closed', code: 'UND_ERR_SOCKET' }, 'other side closed / UND_ERR_SOCKET'],
            [{ message: 'getaddrinfo ENOTFOUND download.example', code: 'ENOTFOUND' }, 'getaddrinfo ENOTFOUND download.example'],
            ['ECONNRESET', 'ECONNRESET'],
        ] as const) {
            it(`preserves the network failure cause: ${detail}`, async () => {
                const error = new TypeError('fetch failed', { cause });
                fetchMock.mock.mockImplementation(async () => { throw error; });
                await assert.rejects(() => utils.downloadUpdateInstaller(config), {
                    message: `Unable to fetch cumulative update page ${config.updateUrl} after 3 attempt(s): fetch failed (${detail})`,
                    cause: error,
                });
                assert.equal(fetchMock.mock.callCount(), 3);
                assert.equal(core.info.mock.calls[0].arguments[0], `Cumulative update page fetch failed (fetch failed (${detail})); retrying (2/3)`);
                assert.equal(core.warning.mock.callCount(), 0);
            });
        }
        it('propagates installer download failures without caching', async () => {
            tc.downloadTool.mock.mockImplementation(async () => { throw new Error('download failed'); });
            await assert.rejects(() => utils.downloadUpdateInstaller(config), /download failed/);
            assert.equal(tc.cacheFile.mock.callCount(), 0);
        });
    });
    describe('.gatherSummaryFiles()', () => {
        const logDir = 'C:\\Program Files\\Microsoft SQL Server\\[0-9]*\\Setup Bootstrap\\Log';
        let globFn: ReturnType<typeof mock.fn>;
        useProgramFiles('C:\\Program Files');
        beforeEach(() => {
            globFn = mock.fn(async () => [] as string[]);
            globCreate.mock.mockImplementation(async () => ({ glob: globFn } as any));
        });
        it('searches the setup logs in the Program Files directory', async () => {
            await utils.gatherSummaryFiles(true);
            assert.deepEqual(globCreate.mock.calls.map((c) => c.arguments[0]), [
                `${logDir}\\Summary.txt`,
                `${logDir}\\[0-9]*_[0-9]*\\Detail.txt`,
            ]);
        });
        it('searches the setup logs on the drive of the Program Files directory', async () => {
            process.env.ProgramFiles = 'E:\\Program Files';
            await utils.gatherSummaryFiles(true);
            assert.deepEqual(globCreate.mock.calls.map((c) => c.arguments[0]), [
                'E:\\Program Files\\Microsoft SQL Server\\[0-9]*\\Setup Bootstrap\\Log\\Summary.txt',
                'E:\\Program Files\\Microsoft SQL Server\\[0-9]*\\Setup Bootstrap\\Log\\[0-9]*_[0-9]*\\Detail.txt',
            ]);
        });
        it('searches C:\\Program Files if the Program Files directory is not set', async () => {
            delete process.env.ProgramFiles;
            await utils.gatherSummaryFiles();
            assert.equal(globCreate.mock.calls[0].arguments[0], `${logDir}\\Summary.txt`);
        });
        it('escapes glob characters in the Program Files directory', async () => {
            process.env.ProgramFiles = 'D:\\Apps [x64]*?';
            await utils.gatherSummaryFiles(true);
            assert.deepEqual(globCreate.mock.calls.map((c) => c.arguments[0]), [
                'D:\\Apps [[]x64][*][?]\\Microsoft SQL Server\\[0-9]*\\Setup Bootstrap\\Log\\Summary.txt',
                'D:\\Apps [[]x64][*][?]\\Microsoft SQL Server\\[0-9]*\\Setup Bootstrap\\Log\\[0-9]*_[0-9]*\\Detail.txt',
            ]);
        });
        it('returns empty array if no files matched', async () => {
            const res = await utils.gatherSummaryFiles();
            assert.deepEqual(res, []);
        });
        it('returns found files', async () => {
            globFn.mock.mockImplementationOnce(async () => ['C:/tmp/summary.txt']);
            const res = await utils.gatherSummaryFiles();
            assert.deepEqual(res, ['C:/tmp/summary.txt']);
            assert.equal(globCreate.mock.callCount(), 1);
        });
        it('tries to find details files', async () => {
            globFn.mock.mockImplementationOnce(async () => ['C:/tmp/summary.txt']);
            const res = await utils.gatherSummaryFiles(true);
            assert.deepEqual(res, ['C:/tmp/summary.txt']);
            assert.equal(globCreate.mock.callCount(), 2);
        });
        it('finds detail file', async () => {
            globFn.mock.mockImplementationOnce(async () => ['C:/tmp/summary.txt'], 0);
            globFn.mock.mockImplementationOnce(async () => ['C:/tmp/2021/details.txt', 'C:/tmp/2022/details.txt'], 1);
            const res = await utils.gatherSummaryFiles(true);
            assert.deepEqual(res, ['C:/tmp/summary.txt', 'C:/tmp/2022/details.txt']);
            assert.equal(globCreate.mock.callCount(), 2);
        });
        const detail = (version: string, run: string) => `C:\\Program Files\\Microsoft SQL Server\\${version}\\Setup Bootstrap\\Log\\${run}\\Detail.txt`;
        it('finds the detail file of the most recent setup run of any version', async () => {
            globFn.mock.mockImplementationOnce(async () => [], 0);
            globFn.mock.mockImplementationOnce(async () => [
                detail('150', '20250102_090000'),
                detail('160', '20250101_120000'),
                detail('160', '20250301_080000'),
                detail('170', '20240615_100000'),
            ], 1);
            const res = await utils.gatherSummaryFiles(true);
            assert.deepEqual(res, [detail('160', '20250301_080000')]);
        });
        for (const order of ['in order', 'in reverse order']) {
            it(`chooses by the full path if two runs have the same start time, ${order}`, async () => {
                const files = [detail('150', '20250301_080000'), detail('160', '20250301_080000')];
                globFn.mock.mockImplementationOnce(async () => [], 0);
                globFn.mock.mockImplementationOnce(async () => (order === 'in order' ? files : files.toReversed()), 1);
                const res = await utils.gatherSummaryFiles(true);
                assert.deepEqual(res, [detail('160', '20250301_080000')]);
            });
        }
    });
    describe('.gatherErrorLogs()', () => {
        let globFn: ReturnType<typeof mock.fn>;
        useProgramFiles('C:\\Program Files');
        beforeEach(() => {
            globFn = mock.fn(async () => [] as string[]);
            globCreate.mock.mockImplementation(async () => ({ glob: globFn } as any));
        });
        it('returns empty array if no files matched', async () => {
            const res = await utils.gatherErrorLogs('MSSQLSERVER');
            assert.deepEqual(res, []);
            assert.equal(core.notice.mock.callCount(), 1);
            assert.equal(core.notice.mock.calls[0].arguments[0], 'No error logs found');
        });
        it('searches the log directory of the instance', async () => {
            await utils.gatherErrorLogs('MSSQLSERVER');
            assert.equal(globCreate.mock.callCount(), 1);
            assert.equal(globCreate.mock.calls[0].arguments[0], 'C:\\Program Files\\Microsoft SQL Server\\MSSQL[0-9]*.MSSQLSERVER\\MSSQL\\Log\\ERRORLOG*');
        });
        it('escapes glob characters in the instance name', async () => {
            await utils.gatherErrorLogs('A[1]*?');
            assert.equal(globCreate.mock.calls[0].arguments[0], 'C:\\Program Files\\Microsoft SQL Server\\MSSQL[0-9]*.A[[]1][*][?]\\MSSQL\\Log\\ERRORLOG*');
        });
        it('searches the instance directory on the drive of the Program Files directory', async () => {
            process.env.ProgramFiles = 'E:\\Program Files';
            await utils.gatherErrorLogs('MSSQLSERVER');
            assert.equal(globCreate.mock.calls[0].arguments[0], 'E:\\Program Files\\Microsoft SQL Server\\MSSQL[0-9]*.MSSQLSERVER\\MSSQL\\Log\\ERRORLOG*');
        });
        it('returns found files oldest first', async () => {
            const dir = 'C:/Program Files/Microsoft SQL Server/MSSQL16.MSSQLSERVER/MSSQL/Log';
            globFn.mock.mockImplementationOnce(async () => [
                `${dir}/ERRORLOG`,
                `${dir}/ERRORLOG.1`,
                `${dir}/ERRORLOG.10`,
                `${dir}/ERRORLOG.2`,
            ]);
            const res = await utils.gatherErrorLogs('MSSQLSERVER');
            assert.deepEqual(res, [
                `${dir}/ERRORLOG.10`,
                `${dir}/ERRORLOG.2`,
                `${dir}/ERRORLOG.1`,
                `${dir}/ERRORLOG`,
            ]);
            assert.equal(core.notice.mock.callCount(), 0);
        });
        describe('with a registered instance', () => {
            const instanceNamesKey = 'HKLM\\SOFTWARE\\Microsoft\\Microsoft SQL Server\\Instance Names\\SQL';
            const parametersKey = 'HKLM\\SOFTWARE\\Microsoft\\Microsoft SQL Server\\MSSQL17.MSSQLSERVER\\MSSQLServer\\Parameters';
            // the instance root contains a lowercase "-e" so that only the -e startup parameter itself can match
            const logDirectory = 'D:\\sql-engine\\MSSQL17.MSSQLSERVER\\MSSQL\\Log';
            let parameters: string;
            beforeEach(() => {
                parameters = [
                    '',
                    `${parametersKey.replace('HKLM', 'HKEY_LOCAL_MACHINE')}`,
                    '    SQLArg0    REG_SZ    -dD:\\sql-engine\\MSSQL17.MSSQLSERVER\\MSSQL\\DATA\\master.mdf',
                    `    SQLArg1    REG_SZ    -e${logDirectory}\\ERRORLOG`,
                    '    SQLArg2    REG_SZ    -lD:\\sql-engine\\MSSQL17.MSSQLSERVER\\MSSQL\\DATA\\mastlog.ldf',
                    '',
                ].join('\r\n');
                exec.getExecOutput.mock.mockImplementation(async (_tool: string, args: string[]) => {
                    if (args[1] === instanceNamesKey) {
                        return {
                            exitCode: 0,
                            stdout: `\r\n${instanceNamesKey.replace('HKLM', 'HKEY_LOCAL_MACHINE')}\r\n    MSSQLSERVER    REG_SZ    MSSQL17.MSSQLSERVER\r\n\r\n`,
                            stderr: '',
                        };
                    }
                    if (args[1] === parametersKey) {
                        return { exitCode: 0, stdout: parameters, stderr: '' };
                    }
                    return { exitCode: 1, stdout: '', stderr: 'ERROR: The system was unable to find the specified registry key or value.' };
                });
                readdir.mock.mockImplementation(async () => [
                    'ERRORLOG',
                    'ERRORLOG.1',
                    'ERRORLOG.10',
                    'ERRORLOG.2',
                    'ERRORLOG.lck',
                    'SQLAGENT.OUT',
                    'log_1.trc',
                ]);
            });
            it('reads the error logs from the startup parameters', async () => {
                const res = await utils.gatherErrorLogs('MSSQLSERVER');
                assert.deepEqual(res, [
                    `${logDirectory}\\ERRORLOG.10`,
                    `${logDirectory}\\ERRORLOG.2`,
                    `${logDirectory}\\ERRORLOG.1`,
                    `${logDirectory}\\ERRORLOG`,
                ]);
                assert.deepEqual(readdir.mock.calls.map((c) => c.arguments[0]), [logDirectory]);
                assert.deepEqual(exec.getExecOutput.mock.calls.map((c) => c.arguments), [
                    ['reg', ['query', instanceNamesKey], { ignoreReturnCode: true, silent: true }],
                    ['reg', ['query', parametersKey], { ignoreReturnCode: true, silent: true }],
                ]);
                assert.equal(globCreate.mock.callCount(), 0);
            });
            it('finds the instance when its name has another case', async () => {
                const res = await utils.gatherErrorLogs('mssqlserver');
                assert.equal(res.at(-1), `${logDirectory}\\ERRORLOG`);
                assert.equal(globCreate.mock.callCount(), 0);
            });
            it('accepts a space after the -e startup parameter', async () => {
                parameters = parameters.replace('REG_SZ    -e', 'REG_SZ    -e ');
                const res = await utils.gatherErrorLogs('MSSQLSERVER');
                assert.equal(res.at(-1), `${logDirectory}\\ERRORLOG`);
            });
            it('uses the default location for other instances', async () => {
                const res = await utils.gatherErrorLogs('OTHER');
                assert.deepEqual(res, []);
                assert.equal(exec.getExecOutput.mock.callCount(), 1);
                assert.equal(globCreate.mock.callCount(), 1);
                assert.equal(globCreate.mock.calls[0].arguments[0], 'C:\\Program Files\\Microsoft SQL Server\\MSSQL[0-9]*.OTHER\\MSSQL\\Log\\ERRORLOG*');
            });
            it('uses the default location if the startup parameters have no error log', async () => {
                parameters = parameters.replace(/^.*SQLArg1.*$/m, '');
                await utils.gatherErrorLogs('MSSQLSERVER');
                assert.equal(readdir.mock.callCount(), 0);
                assert.equal(globCreate.mock.callCount(), 1);
            });
        });
    });
    describe('.findAdministratorsGroup()', () => {
        const output = (stdout: string, exitCode = 0, stderr = '') => {
            exec.getExecOutput.mock.mockImplementation(async () => ({ exitCode, stdout, stderr }));
        };
        it('looks the group up by its security identifier', async () => {
            output('BUILTIN\\Administrators\r\n');
            assert.equal(await utils.findAdministratorsGroup(), 'BUILTIN\\Administrators');
            const [tool, args, options] = exec.getExecOutput.mock.calls[0].arguments as unknown as [string, string[], object];
            assert.equal(tool, 'powershell');
            assert.deepEqual(args, [
                '-NoProfile',
                '-NonInteractive',
                '-Command',
                "[Console]::OutputEncoding = [Text.Encoding]::UTF8; ([Security.Principal.SecurityIdentifier]'S-1-5-32-544').Translate([Security.Principal.NTAccount]).Value",
            ]);
            assert.deepEqual(options, { ignoreReturnCode: true, silent: true });
        });
        for (const [stdout, name] of [
            ['VORDEFINIERT\\Administratoren\r\n', 'VORDEFINIERT\\Administratoren'],
            ['\uFEFFBUILTIN\\Администраторы\r\n', 'BUILTIN\\Администраторы'],
        ]) {
            it(`returns ${name}`, async () => {
                output(stdout);
                assert.equal(await utils.findAdministratorsGroup(), name);
            });
        }
        for (const [description, prepare] of [
            ['PowerShell fails', () => output('BUILTIN\\Wrong\r\n', 1, 'Exception calling "Translate"')],
            ['the output is empty', () => output('\r\n')],
            ['the output is not a group name', () => output('S-1-5-32-544\r\n')],
            ['the output has more than one line', () => output('WARNING\r\nBUILTIN\\Administrators\r\n')],
            ['PowerShell cannot run', () => exec.getExecOutput.mock.mockImplementation(async () => {
                throw new Error('Unable to locate executable file: powershell');
            })],
        ] as [string, () => void][]) {
            it(`uses the English name if ${description}`, async () => {
                prepare();
                assert.equal(await utils.findAdministratorsGroup(), 'BUILTIN\\Administrators');
                assert.ok(core.info.mock.calls.some((c) => String(c.arguments[0]).startsWith('Unable to look up the name of the Administrators group, using the English name: ')));
            });
        }
    });
    describe('.findInstanceDirArgs()', () => {
        const env = { ProgramFiles: process.env.ProgramFiles, RUNNER_TEMP: process.env.RUNNER_TEMP };
        let sectorSizes: Record<string, [number, number] | undefined>;
        // the output of fsutil fsinfo sectorinfo, with a file system value that must be ignored
        const sectorInfo = ([atomicity, performance]: [number, number]) => [
            'LogicalBytesPerSector :                                 512',
            `PhysicalBytesPerSectorForAtomicity :                    ${atomicity}`,
            `PhysicalBytesPerSectorForPerformance :                  ${performance}`,
            'FileSystemEffectivePhysicalBytesPerSectorForAtomicity : 16384',
            'Device Alignment :                                      Aligned (0x000)',
            'Partition alignment on device :                         Aligned (0x000)',
            'No Seek Penalty',
            'Trim Supported',
            '',
        ].join('\r\n');
        const fsutilCalls = () => exec.getExecOutput.mock.calls.map((c) => c.arguments.slice(0, 2));
        beforeEach(() => {
            process.env.ProgramFiles = 'C:\\Program Files';
            process.env.RUNNER_TEMP = 'D:\\a\\_temp';
            sectorSizes = { 'C:': [8192, 8192], 'D:': [4096, 4096] };
            exec.getExecOutput.mock.mockImplementation(async (_tool: string, args: string[]) => {
                const sizes = sectorSizes[args[2]];
                if (!sizes) {
                    return { exitCode: 1, stdout: 'Error:  The system cannot find the path specified.\r\n', stderr: '' };
                }
                return { exitCode: 0, stdout: sectorInfo(sizes), stderr: '' };
            });
        });
        afterEach(() => {
            for (const [name, value] of Object.entries(env)) {
                if (value === undefined) {
                    delete process.env[name];
                } else {
                    process.env[name] = value;
                }
            }
        });
        it('does nothing if the default volume reports 4 KB sectors', async () => {
            sectorSizes['C:'] = [4096, 4096];
            assert.deepEqual(await utils.findInstanceDirArgs([]), []);
            assert.deepEqual(exec.getExecOutput.mock.calls.map((c) => c.arguments), [
                ['fsutil', ['fsinfo', 'sectorinfo', 'C:'], { ignoreReturnCode: true, silent: true }],
            ]);
            assert.equal(core.warning.mock.callCount(), 0);
        });
        it('does nothing if the default volume reports 512-byte sectors', async () => {
            sectorSizes['C:'] = [512, 512];
            assert.deepEqual(await utils.findInstanceDirArgs([]), []);
            assert.equal(core.warning.mock.callCount(), 0);
        });
        it('moves the instance to the volume of the temporary directory', async () => {
            assert.deepEqual(await utils.findInstanceDirArgs(['/SQLTEMPDBFILECOUNT=4']), [
                '/INSTANCEDIR="D:\\Microsoft SQL Server"',
                '/INSTALLSQLDATADIR="D:\\Microsoft SQL Server"',
            ]);
            assert.deepEqual(fsutilCalls(), [
                ['fsutil', ['fsinfo', 'sectorinfo', 'C:']],
                ['fsutil', ['fsinfo', 'sectorinfo', 'D:']],
            ]);
            assert.equal(core.warning.mock.callCount(), 1);
            assert.equal(core.warning.mock.calls[0].arguments[0], 'C: reports a physical sector size of 8192 bytes, which SQL Server can\'t use. Installing the instance in D:\\Microsoft SQL Server instead. To choose the directory yourself, set /INSTANCEDIR and /INSTALLSQLDATADIR in install-arguments.');
        });
        it('uses the larger of the two physical sector sizes', async () => {
            sectorSizes['C:'] = [4096, 8192];
            assert.equal((await utils.findInstanceDirArgs([])).length, 2);
            sectorSizes['C:'] = [8192, 4096];
            assert.equal((await utils.findInstanceDirArgs([])).length, 2);
        });
        it('checks the volume of the Program Files directory', async () => {
            process.env.ProgramFiles = 'e:\\Program Files';
            sectorSizes = { 'E:': [8192, 8192], 'D:': [4096, 4096] };
            assert.deepEqual(await utils.findInstanceDirArgs([]), [
                '/INSTANCEDIR="D:\\Microsoft SQL Server"',
                '/INSTALLSQLDATADIR="D:\\Microsoft SQL Server"',
            ]);
            assert.equal(fsutilCalls()[0][1][2], 'E:');
        });
        it('checks C: if the Program Files directory is not set', async () => {
            delete process.env.ProgramFiles;
            await utils.findInstanceDirArgs([]);
            assert.equal(fsutilCalls()[0][1][2], 'C:');
        });
        for (const arg of ['INSTANCEDIR', 'INSTALLSQLDATADIR']) {
            it(`does nothing if install-arguments has ${arg}`, async () => {
                assert.deepEqual(await utils.findInstanceDirArgs(['/SQLTEMPDBFILECOUNT=4', arg]), []);
                assert.equal(exec.getExecOutput.mock.callCount(), 0);
                assert.equal(core.warning.mock.callCount(), 0);
            });
        }
        it('does not treat other directory arguments as a choice of instance directory', async () => {
            assert.equal((await utils.findInstanceDirArgs(['/SQLUSERDBDIR="E:\\Data"', '/INSTANCEDIRECTORY=E:\\SQL'])).length, 2);
        });
        it('warns and does nothing if the temporary directory volume also reports large sectors', async () => {
            sectorSizes['D:'] = [8192, 8192];
            assert.deepEqual(await utils.findInstanceDirArgs([]), []);
            assert.equal(core.warning.mock.callCount(), 1);
            assert.equal(core.warning.mock.calls[0].arguments[0], 'C: reports a physical sector size of 8192 bytes, which SQL Server can\'t use. No other volume with a supported sector size was found, so setup is likely to fail. See https://learn.microsoft.com/en-us/troubleshoot/sql/database-engine/database-file-operations/troubleshoot-os-4kb-disk-sector-size');
        });
        it('warns and does nothing if the temporary directory is on the default volume', async () => {
            process.env.RUNNER_TEMP = 'C:\\actions-runner\\_work\\_temp';
            assert.deepEqual(await utils.findInstanceDirArgs([]), []);
            assert.equal(exec.getExecOutput.mock.callCount(), 1);
            assert.equal(core.warning.mock.callCount(), 1);
        });
        it('warns and does nothing if there is no temporary directory', async () => {
            delete process.env.RUNNER_TEMP;
            assert.deepEqual(await utils.findInstanceDirArgs([]), []);
            assert.equal(exec.getExecOutput.mock.callCount(), 1);
            assert.equal(core.warning.mock.callCount(), 1);
        });
        it('warns and does nothing if the sector size of the temporary directory volume is unknown', async () => {
            sectorSizes['D:'] = undefined;
            assert.deepEqual(await utils.findInstanceDirArgs([]), []);
            assert.equal(core.warning.mock.callCount(), 1);
        });
        it('does nothing if fsutil fails', async () => {
            sectorSizes['C:'] = undefined;
            assert.deepEqual(await utils.findInstanceDirArgs([]), []);
            assert.equal(core.warning.mock.callCount(), 0);
        });
        it('does nothing if fsutil does not report the physical sector sizes', async () => {
            exec.getExecOutput.mock.mockImplementation(async () => ({ exitCode: 0, stdout: 'LogicalBytesPerSector : 512\r\n', stderr: '' }));
            assert.deepEqual(await utils.findInstanceDirArgs([]), []);
            assert.equal(core.warning.mock.callCount(), 0);
        });
        it('does nothing if fsutil cannot be run', async () => {
            exec.getExecOutput.mock.mockImplementation(async () => {
                throw new Error('Unable to locate executable file: fsutil');
            });
            assert.deepEqual(await utils.findInstanceDirArgs([]), []);
            assert.equal(core.warning.mock.callCount(), 0);
            assert.ok(core.debug.mock.calls.some((c) => String(c.arguments[0]).includes('Unable to locate executable file: fsutil')));
        });
    });
});
