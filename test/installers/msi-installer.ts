import { randomUUID } from 'node:crypto';
import { tmpdir } from 'node:os';
import { win32 } from 'node:path';
import { describe, it, beforeEach, afterEach, mock } from 'node:test';
import assert from 'node:assert/strict';

const core = {
    info: mock.fn(),
    debug: mock.fn(),
    warning: mock.fn(),
    isDebug: mock.fn(() => false),
};
const tc = {
    find: mock.fn(() => ''),
    downloadTool: mock.fn(async () => 'C:\\tmp\\installer'),
    cacheFile: mock.fn(async () => 'C:\\cache\\installer'),
};
const io = { mv: mock.fn(async () => {}) };
const exec = { exec: mock.fn(async () => 0) };
const readFile = mock.fn(async () => Buffer.from(''));

mock.module('@actions/core', { namedExports: core });
mock.module('@actions/tool-cache', { namedExports: tc });
mock.module('@actions/io', { namedExports: io });
mock.module('@actions/exec', { namedExports: exec });
mock.module('node:fs/promises', { namedExports: { readFile } });
mock.module('node:path', { namedExports: { ...win32 }, defaultExport: win32 });

const { MsiInstaller } = await import('../../src/installers/index.ts');
const { toCacheVersion } = await import('../../src/tool-cache.ts');

describe('MsiInstaller', () => {
    const runnerTemp = process.env.RUNNER_TEMP;
    afterEach(() => {
        if (runnerTemp === undefined) {
            delete process.env.RUNNER_TEMP;
        } else {
            process.env.RUNNER_TEMP = runnerTemp;
        }
    });
    beforeEach(() => {
        process.env.RUNNER_TEMP = 'D:\\a\\_temp';
        for (const fn of [core.info, core.debug, core.warning, tc.find, tc.downloadTool, tc.cacheFile, io.mv, exec.exec, readFile]) {
            fn.mock.resetCalls();
        }
        tc.find.mock.mockImplementation(() => '');
        tc.cacheFile.mock.mockImplementation(async () => 'C:\\cache\\installer');
        tc.downloadTool.mock.mockImplementation(async () => 'C:\\tmp\\installer');
        io.mv.mock.mockImplementation(async () => {});
        exec.exec.mock.mockImplementation(async () => 0);
        core.isDebug.mock.mockImplementation(() => false);
        readFile.mock.mockImplementation(async () => Buffer.from('\ufeffMSI (s) Return value 3.', 'utf16le'));
    });
    describe('.constructor()', () => {
        it('populates options', () => {
            const installer = new MsiInstaller({
                name: 'test',
                version: '1.0.0',
                urls: { x86: 'https://example.com/x86.msi', x64: 'https://example.com/x64.msi' },
            });
            assert.equal(installer.name, 'test');
            assert.equal(installer.version, '1.0.0');
            assert.deepEqual((installer as any).urls, { x86: 'https://example.com/x86.msi', x64: 'https://example.com/x64.msi' });
            assert.equal((installer as any).silent, true);
            assert.equal((installer as any).guid, undefined);
            assert.deepEqual((installer as any).extraArgs, []);
        });
        it('allows silent to be false', () => {
            const installer = new MsiInstaller({
                name: 'test',
                version: '1.0.0',
                urls: { x86: 'https://example.com/x86.msi', x64: 'https://example.com/x64.msi' },
                silent: false,
            });
            assert.equal((installer as any).silent, false);
        });
        it('accepts extra args', () => {
            const installer = new MsiInstaller({
                name: 'test',
                version: '1.0.0',
                urls: { x86: 'https://example.com/x86.msi', x64: 'https://example.com/x64.msi' },
                extraArgs: ['/q'],
            });
            assert.deepEqual((installer as any).extraArgs, ['/q']);
        });
    });
    describe('.installUrl', () => {
        let arch: PropertyDescriptor;
        beforeEach(() => {
            arch = Object.getOwnPropertyDescriptor(process, 'arch')!;
        });
        afterEach(() => {
            Object.defineProperty(process, 'arch', arch);
        });
        describe('x86', () => {
            beforeEach(() => {
                Object.defineProperty(process, 'arch', { value: 'x32' });
            });
            it('fetches the install URL for x86 arch', () => {
                const installer = new MsiInstaller({
                    name: 'test',
                    version: '1.0.0',
                    urls: { x86: 'https://example.com/x86.msi', x64: 'https://example.com/x64.msi' },
                });
                assert.equal((installer as any).installUrl, 'https://example.com/x86.msi');
            });
            it('fetches the install URL if there is only one on x86', () => {
                const installer = new MsiInstaller({
                    name: 'test',
                    version: '1.0.0',
                    urls: { x64: 'https://example.com/x64.msi' },
                });
                assert.equal((installer as any).installUrl, 'https://example.com/x64.msi');
            });
        });
        describe('x64', () => {
            beforeEach(() => {
                Object.defineProperty(process, 'arch', { value: 'x64' });
            });
            it('fetches the install URL for x64 arch', () => {
                const installer = new MsiInstaller({
                    name: 'test',
                    version: '1.0.0',
                    urls: { x86: 'https://example.com/x86.msi', x64: 'https://example.com/x64.msi' },
                });
                assert.equal((installer as any).installUrl, 'https://example.com/x64.msi');
            });
            it('fetches the install URL if there is only one on x64', () => {
                const installer = new MsiInstaller({
                    name: 'test',
                    version: '1.0.0',
                    urls: { x86: 'https://example.com/x86.msi' },
                });
                assert.equal((installer as any).installUrl, 'https://example.com/x86.msi');
            });
        });
    });
    describe('.install()', () => {
        let arch: PropertyDescriptor;
        beforeEach(() => {
            arch = Object.getOwnPropertyDescriptor(process, 'arch')!;
        });
        afterEach(() => {
            Object.defineProperty(process, 'arch', arch);
        });
        for (const [processArch, installerArch] of [['x64', 'x64'], ['arm64', 'x86']]) {
            it(`looks up and caches the installer for the same arch on ${processArch}`, async () => {
                Object.defineProperty(process, 'arch', { value: processArch });
                const installer = new MsiInstaller({
                    name: 'test',
                    version: '18',
                    urls: { x86: 'https://example.com/x86.msi', x64: 'https://example.com/x64.msi' },
                });
                await installer.install();
                const cacheVersion = toCacheVersion('18', [`https://example.com/${installerArch}.msi`]);
                assert.deepEqual(tc.find.mock.calls[0].arguments, ['test', cacheVersion, installerArch]);
                assert.deepEqual(tc.cacheFile.mock.calls[0].arguments.slice(1), ['test.msi', 'test', cacheVersion, installerArch]);
            });
        }
        it('uses the URL of the other arch for the cache if it is the only one', async () => {
            Object.defineProperty(process, 'arch', { value: 'x64' });
            const installer = new MsiInstaller({
                name: 'test',
                version: '18',
                urls: { x86: 'https://example.com/x86.msi' },
            });
            await installer.install();
            const cacheVersion = toCacheVersion('18', ['https://example.com/x86.msi']);
            assert.deepEqual(tc.find.mock.calls[0].arguments, ['test', cacheVersion, 'x64']);
            assert.deepEqual(tc.cacheFile.mock.calls[0].arguments.slice(1), ['test.msi', 'test', cacheVersion, 'x64']);
        });
        it('returns a cached path if found', async () => {
            tc.find.mock.mockImplementation(() => 'C:\\cache\\test\\x86');
            const installer = new MsiInstaller({
                name: 'test',
                version: '1.0.0',
                urls: { x86: 'https://example.com/x86.msi' },
            });
            await installer.install();
            assert.equal(tc.downloadTool.mock.callCount(), 0);
            assert.equal(tc.cacheFile.mock.callCount(), 0);
            assert.equal(exec.exec.mock.callCount(), 1);
            assert.deepEqual(exec.exec.mock.calls[0].arguments, [
                'msiexec',
                ['/passive', '/norestart', '/l*v', '"D:\\a\\_temp\\test-1.0.0.log"', '/i', '"C:\\cache\\test\\x86\\test.msi"'],
                { windowsVerbatimArguments: true, ignoreReturnCode: true },
            ]);
        });
        it('downloads the tool if no cached path if found', async () => {
            const installer = new MsiInstaller({
                name: 'test',
                version: '1.0.0',
                urls: { x86: 'https://example.com/x86.msi' },
            });
            await installer.install();
            assert.equal(tc.downloadTool.mock.callCount(), 1);
            assert.equal(tc.cacheFile.mock.callCount(), 1);
            assert.deepEqual(exec.exec.mock.calls[0].arguments, [
                'msiexec',
                ['/passive', '/norestart', '/l*v', '"D:\\a\\_temp\\test-1.0.0.log"', '/i', '"C:\\cache\\installer\\test.msi"'],
                { windowsVerbatimArguments: true, ignoreReturnCode: true },
            ]);
        });
        it('installs with APPGUID option if supplied', async () => {
            const appGuid = randomUUID();
            const installer = new MsiInstaller({
                name: 'test',
                version: '1.0.0',
                urls: { x86: 'https://example.com/x86.msi' },
                appGuid,
            });
            await installer.install();
            assert.deepEqual(exec.exec.mock.calls[0].arguments, [
                'msiexec',
                ['/passive', '/norestart', '/l*v', '"D:\\a\\_temp\\test-1.0.0.log"', '/i', '"C:\\cache\\installer\\test.msi"', `APPGUID={${appGuid}}`],
                { windowsVerbatimArguments: true, ignoreReturnCode: true },
            ]);
        });
        it('installs without /passive flag if not silent', async () => {
            const installer = new MsiInstaller({
                name: 'test',
                version: '1.0.0',
                urls: { x86: 'https://example.com/x86.msi' },
                silent: false,
            });
            await installer.install();
            assert.deepEqual(exec.exec.mock.calls[0].arguments, [
                'msiexec',
                ['/norestart', '/l*v', '"D:\\a\\_temp\\test-1.0.0.log"', '/i', '"C:\\cache\\installer\\test.msi"'],
                { windowsVerbatimArguments: true, ignoreReturnCode: true },
            ]);
        });
        it('warns and carries on if the installer requests a reboot', async () => {
            exec.exec.mock.mockImplementation(async () => 3010);
            const installer = new MsiInstaller({
                name: 'test',
                version: '1.0.0',
                urls: { x86: 'https://example.com/x86.msi' },
            });
            await installer.install();
            assert.deepEqual(core.warning.mock.calls.map((c) => c.arguments[0]), [
                'test installer succeeded but requested a reboot (exit code 3010); continuing without rebooting, but later installers can fail until the runner restarts',
            ]);
            assert.equal(core.info.mock.calls.at(-1)?.arguments[0], 'Install complete');
        });
        for (const exitCode of [1, 1603, 1641]) {
            it(`fails if the installer exits with ${exitCode}`, async () => {
                exec.exec.mock.mockImplementation(async () => exitCode);
                const installer = new MsiInstaller({
                    name: 'test',
                    version: '1.0.0',
                    urls: { x86: 'https://example.com/x86.msi' },
                });
                await assert.rejects(() => installer.install(), { message: `test installer failed with exit code ${exitCode}` });
                assert.equal(core.info.mock.calls.some((c) => c.arguments[0] === 'Install complete'), false);
                assert.deepEqual(readFile.mock.calls.map((c) => c.arguments), [['D:\\a\\_temp\\test-1.0.0.log']]);
                assert.deepEqual(core.info.mock.calls.slice(-2).map((c) => c.arguments[0]), [
                    'Log of the test installer (D:\\a\\_temp\\test-1.0.0.log):',
                    'MSI (s) Return value 3.',
                ]);
            });
        }
        it('still reports the exit code if the log cannot be read', async () => {
            exec.exec.mock.mockImplementation(async () => 1603);
            readFile.mock.mockImplementation(async () => {
                throw new Error('ENOENT: no such file or directory');
            });
            const installer = new MsiInstaller({
                name: 'test',
                version: '1.0.0',
                urls: { x86: 'https://example.com/x86.msi' },
            });
            await assert.rejects(() => installer.install(), { message: 'test installer failed with exit code 1603' });
            assert.deepEqual(core.warning.mock.calls.map((c) => c.arguments[0]), [
                'Unable to read the test installer log: ENOENT: no such file or directory',
            ]);
        });
        for (const [exitCode, debug, printed] of [[0, false, false], [3010, false, false], [0, true, true], [3010, true, true]] as const) {
            it(`${printed ? 'prints' : 'does not print'} the log after exit code ${exitCode} ${debug ? 'in' : 'without'} debug mode`, async () => {
                exec.exec.mock.mockImplementation(async () => exitCode);
                core.isDebug.mock.mockImplementation(() => debug);
                const installer = new MsiInstaller({
                    name: 'test',
                    version: '1.0.0',
                    urls: { x86: 'https://example.com/x86.msi' },
                });
                await installer.install();
                assert.equal(readFile.mock.callCount(), printed ? 1 : 0);
                assert.equal(core.info.mock.calls.some((c) => c.arguments[0] === 'MSI (s) Return value 3.'), printed);
            });
        }
        it('writes the log to the temporary directory of the system without RUNNER_TEMP', async () => {
            delete process.env.RUNNER_TEMP;
            const installer = new MsiInstaller({
                name: 'test',
                version: '1.0.0',
                urls: { x86: 'https://example.com/x86.msi' },
            });
            await installer.install();
            const args = exec.exec.mock.calls[0].arguments[1] as string[];
            assert.equal(args[args.indexOf('/l*v') + 1], `"${win32.join(tmpdir(), 'test-1.0.0.log')}"`);
        });
        it('installs with extra supplied args', async () => {
            const installer = new MsiInstaller({
                name: 'test',
                version: '1.0.0',
                urls: { x86: 'https://example.com/x86.msi' },
                extraArgs: ['REINSTALL="ALL"'],
            });
            await installer.install();
            assert.deepEqual(exec.exec.mock.calls[0].arguments, [
                'msiexec',
                ['/passive', '/norestart', '/l*v', '"D:\\a\\_temp\\test-1.0.0.log"', '/i', '"C:\\cache\\installer\\test.msi"', 'REINSTALL="ALL"'],
                { windowsVerbatimArguments: true, ignoreReturnCode: true },
            ]);
        });
    });
});
