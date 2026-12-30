// static imports bind before the mock.module() calls below, so this is the real readFile
import { readFile } from 'node:fs/promises';
import { win32 } from 'node:path';
import { describe, it, beforeEach, afterEach, mock } from 'node:test';
import assert from 'node:assert/strict';
import { load } from 'js-yaml';

const action = load(await readFile(new URL('../action.yml', import.meta.url), 'utf8')) as { inputs: Record<string, { description: string }> };

const core = {
    info: mock.fn(),
    debug: mock.fn(),
    isDebug: mock.fn(() => false),
};
const tc = {
    find: mock.fn(),
    downloadTool: mock.fn(),
    cacheFile: mock.fn(),
};
const exec = { exec: mock.fn() };
const io = { mv: mock.fn() };

mock.module('@actions/core', { namedExports: core });
mock.module('@actions/tool-cache', { namedExports: tc });
mock.module('@actions/exec', { namedExports: exec });
mock.module('@actions/io', { namedExports: io });
mock.module('node:path', { namedExports: { ...win32 }, defaultExport: win32 });

const { default: installOdbc } = await import('../src/install-odbc.ts');
const { toCacheVersion } = await import('../src/tool-cache.ts');

describe('install-odbc', () => {
    const runnerTemp = process.env.RUNNER_TEMP;
    let arch: PropertyDescriptor;
    beforeEach(() => {
        arch = Object.getOwnPropertyDescriptor(process, 'arch')!;
        process.env.RUNNER_TEMP = 'D:\\a\\_temp';
        for (const fn of [core.info, core.debug, tc.find, tc.downloadTool, tc.cacheFile, exec.exec, io.mv]) {
            fn.mock.resetCalls();
        }
        tc.find.mock.mockImplementation(() => '');
        tc.downloadTool.mock.mockImplementation(async () => 'C:\\tmp\\downloads');
        tc.cacheFile.mock.mockImplementation(async () => 'C:\\tmp\\cache\\');
        exec.exec.mock.mockImplementation(async () => 0);
        io.mv.mock.mockImplementation(async () => {});
    });
    afterEach(() => {
        Object.defineProperty(process, 'arch', arch);
        if (runnerTemp === undefined) {
            delete process.env.RUNNER_TEMP;
        } else {
            process.env.RUNNER_TEMP = runnerTemp;
        }
    });
    describe('.installOdbc()', () => {
        it('throws for bad version', async () => {
            await assert.rejects(() => installOdbc('10'), {
                message: 'Invalid ODBC version supplied 10. Must be one of 18, 17.',
            });
        });
        for (const version of ['17', '18']) {
            it(`installs the build of ${version} that the odbc-version description gives`, async () => {
                await installOdbc(version);
                const build = core.info.mock.calls.map((c) => String(c.arguments[0]).match(/^Installing ODBC driver ([\d.]+)$/)?.[1]).find(Boolean);
                assert.ok(build?.startsWith(`${version}.`), build);
                const { description } = action.inputs['odbc-version'];
                assert.ok(description.includes(`${version} (installs ${build})`), description);
            });
        }
        for (const [version, nodeArch, linkId] of [
            ['18', 'x64', '2378279'],
            ['18', 'ia32', '2378646'],
            ['17', 'x64', '2388792'],
            ['17', 'ia32', '2388986'],
        ]) {
            it(`downloads the ${nodeArch} installer of ${version}`, async () => {
                Object.defineProperty(process, 'arch', { value: nodeArch });
                await installOdbc(version);
                assert.deepEqual(tc.downloadTool.mock.calls.map((c) => c.arguments), [[`https://go.microsoft.com/fwlink/?linkid=${linkId}`]]);
            });
        }
        it('installs from cache', async () => {
            Object.defineProperty(process, 'arch', { value: 'x64' });
            tc.find.mock.mockImplementation(() => 'C:\\tmp\\');
            await installOdbc('18');
            assert.deepEqual(tc.find.mock.calls[0].arguments, ['msodbcsql', toCacheVersion('18', ['https://go.microsoft.com/fwlink/?linkid=2378279']), 'x64']);
            assert.equal(tc.downloadTool.mock.callCount(), 0);
            assert.equal(exec.exec.mock.callCount(), 1);
            assert.deepEqual(exec.exec.mock.calls[0].arguments, [
                'msiexec',
                [
                    '/passive',
                    '/norestart',
                    '/l*v',
                    '"D:\\a\\_temp\\msodbcsql-18.log"',
                    '/i',
                    '"C:\\tmp\\msodbcsql.msi"',
                    'IACCEPTMSODBCSQLLICENSETERMS=YES',
                ],
                { windowsVerbatimArguments: true, ignoreReturnCode: true },
            ]);
        });
        it('installs from web (x64)', async () => {
            Object.defineProperty(process, 'arch', { value: 'x64' });
            await installOdbc('17');
            assert.equal(tc.downloadTool.mock.callCount(), 1);
            assert.equal(tc.downloadTool.mock.calls[0].arguments[0], 'https://go.microsoft.com/fwlink/?linkid=2388792');
            assert.equal(tc.cacheFile.mock.callCount(), 1);
            assert.deepEqual(exec.exec.mock.calls[0].arguments, [
                'msiexec',
                [
                    '/passive',
                    '/norestart',
                    '/l*v',
                    '"D:\\a\\_temp\\msodbcsql-17.log"',
                    '/i',
                    '"C:\\tmp\\cache\\msodbcsql.msi"',
                    'IACCEPTMSODBCSQLLICENSETERMS=YES',
                ],
                { windowsVerbatimArguments: true, ignoreReturnCode: true },
            ]);
        });
        it('installs from web (x32)', async () => {
            Object.defineProperty(process, 'arch', { value: 'x32' });
            await installOdbc('17');
            assert.equal(tc.downloadTool.mock.callCount(), 1);
            assert.equal(tc.downloadTool.mock.calls[0].arguments[0], 'https://go.microsoft.com/fwlink/?linkid=2388986');
            assert.equal(tc.cacheFile.mock.callCount(), 1);
            assert.deepEqual(exec.exec.mock.calls[0].arguments, [
                'msiexec',
                [
                    '/passive',
                    '/norestart',
                    '/l*v',
                    '"D:\\a\\_temp\\msodbcsql-17.log"',
                    '/i',
                    '"C:\\tmp\\cache\\msodbcsql.msi"',
                    'IACCEPTMSODBCSQLLICENSETERMS=YES',
                ],
                { windowsVerbatimArguments: true, ignoreReturnCode: true },
            ]);
        });
    });
});
