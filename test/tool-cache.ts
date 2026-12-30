import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join as joinPaths } from 'node:path';
import { after, before, describe, it, mock } from 'node:test';
import assert from 'node:assert/strict';

// These tests deliberately run against the real @actions/tool-cache rather than a mock: a mocked
// `find()` hid the fact that tools cached under non-semver versions could never be found again.
// Only its logging is silenced.
mock.module('@actions/core', { namedExports: { debug: () => {}, isDebug: () => false } });

const { cacheToolDir, cacheToolFile, findCachedTool, getMediaUrls, toCacheVersion } = await import('../src/tool-cache.ts');
const tc = await import('@actions/tool-cache');
const { VERSIONS } = await import('../src/versions.ts');

describe('tool-cache', () => {
    const urls = ['https://example.com/tool.exe'];
    const otherUrls = ['https://example.com/other/tool.exe'];
    const env = { RUNNER_TOOL_CACHE: process.env.RUNNER_TOOL_CACHE, RUNNER_TEMP: process.env.RUNNER_TEMP };
    let tmp: string;
    let sourceDir: string;
    let sourceFile: string;
    before(async () => {
        tmp = await mkdtemp(joinPaths(tmpdir(), 'setup-sqlserver-tool-cache-'));
        process.env.RUNNER_TOOL_CACHE = joinPaths(tmp, 'cache');
        process.env.RUNNER_TEMP = joinPaths(tmp, 'temp');
        sourceDir = joinPaths(tmp, 'source');
        sourceFile = joinPaths(tmp, 'download');
        await mkdir(sourceDir);
        await writeFile(joinPaths(sourceDir, 'setup.exe'), 'setup');
        await writeFile(sourceFile, 'download');
    });
    after(async () => {
        for (const [key, value] of Object.entries(env)) {
            if (value === undefined) {
                delete process.env[key];
            } else {
                process.env[key] = value;
            }
        }
        await rm(tmp, { recursive: true, force: true });
    });
    describe('.toCacheVersion()', () => {
        it('pads versions to three parts and adds a hash of the URLs', () => {
            const mediaUrls = ['https://example.com/a.exe', 'https://example.com/a.box'];
            assert.equal(toCacheVersion('2022', mediaUrls), '2022.0.0-ua2e712a1');
            assert.equal(toCacheVersion('17.1', mediaUrls), '17.1.0-ua2e712a1');
            assert.equal(toCacheVersion('1.0.0', mediaUrls), '1.0.0-ua2e712a1');
        });
        it('changes when any of the URLs changes', () => {
            const versions = [
                ['https://example.com/a.exe', 'https://example.com/a.box'],
                ['https://example.com/b.exe', 'https://example.com/a.box'],
                ['https://example.com/a.exe', 'https://example.com/b.box'],
                ['https://example.com/a.exe'],
            ].map((mediaUrls) => toCacheVersion('2022', mediaUrls));
            assert.equal(new Set(versions).size, versions.length);
        });
        it('is an explicit version when the hash is a number with a leading zero', async () => {
            const numeric = ['https://example.com/41'];
            assert.equal(toCacheVersion('2022', numeric), '2022.0.0-u06830875');
            assert.equal(tc.isExplicitVersion(toCacheVersion('2022', numeric)), true);
            const toolPath = await cacheToolFile(sourceFile, 'tool.exe', 'numeric', '2022', numeric);
            assert.equal(findCachedTool('numeric', '2022', numeric), toolPath);
        });
    });
    describe('.getMediaUrls()', () => {
        it('returns every URL that the install media comes from', () => {
            const updateUrl = 'https://example.com/update.html';
            const exeUrl = 'https://example.com/a.exe';
            const boxUrl = 'https://example.com/a.box';
            const sseiUrl = 'https://example.com/ssei.exe';
            assert.deepEqual(getMediaUrls({ version: '2022', boxUrl, exeUrl, updateUrl }), [exeUrl, boxUrl]);
            assert.deepEqual(getMediaUrls({ version: '2014', exeUrl }), [exeUrl]);
            assert.deepEqual(getMediaUrls({ version: '2025', sseiUrl, updateUrl }), [sseiUrl]);
        });
    });
    describe('.cacheToolDir()', () => {
        for (const [version, config] of VERSIONS) {
            it(`can be found again for SQL Server ${version}`, async () => {
                const toolPath = await cacheToolDir(sourceDir, 'sqlserver', version, getMediaUrls(config));
                assert.equal(findCachedTool('sqlserver', version, getMediaUrls(config)), toolPath);
                assert.equal(await readFile(joinPaths(toolPath, 'setup.exe'), 'utf8'), 'setup');
            });
        }
    });
    describe('.cacheToolFile()', () => {
        for (const version of VERSIONS.keys()) {
            it(`can be found again for SQL Server ${version}`, async () => {
                const toolPath = await cacheToolFile(sourceFile, 'sqlupdate.exe', 'sqlupdate', version, urls);
                assert.equal(findCachedTool('sqlupdate', version, urls), toolPath);
                assert.equal(await readFile(joinPaths(toolPath, 'sqlupdate.exe'), 'utf8'), 'download');
            });
        }
    });
    describe('.findCachedTool()', () => {
        it('returns an empty string for a version that has not been cached', async () => {
            await cacheToolFile(sourceFile, 'tool.exe', 'uncached', '2019', urls);
            assert.equal(findCachedTool('uncached', '2022', urls), '');
        });
        it('only finds tools cached from the same URLs', async () => {
            const toolPath = await cacheToolFile(sourceFile, 'tool.exe', 'url', '2022', urls);
            assert.equal(findCachedTool('url', '2022', otherUrls), '');
            // both files stay in the cache, so that different versions of the action can use one runner
            const otherPath = await cacheToolFile(sourceFile, 'tool.exe', 'url', '2022', otherUrls);
            assert.notEqual(otherPath, toolPath);
            assert.equal(findCachedTool('url', '2022', urls), toolPath);
            assert.equal(findCachedTool('url', '2022', otherUrls), otherPath);
        });
        it('does not find a tool that an older version of the action cached without its URLs', async () => {
            await tc.cacheFile(sourceFile, 'tool.exe', 'old', '2022.0.0');
            assert.equal(findCachedTool('old', '2022', urls), '');
        });
        it('only finds tools cached for the same arch', async () => {
            const toolPath = await cacheToolFile(sourceFile, 'tool.exe', 'arch', '18', urls, 'x86');
            assert.equal(findCachedTool('arch', '18', urls, 'x86'), toolPath);
            assert.equal(findCachedTool('arch', '18', urls, 'x64'), '');
        });
    });
});
