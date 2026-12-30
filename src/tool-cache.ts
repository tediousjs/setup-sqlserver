import { createHash } from 'node:crypto';
import * as tc from '@actions/tool-cache';
import type { VersionConfig } from './versions.ts';

/**
 * Get the explicit semver version that a tool is stored under in the tool cache,
 * e.g. `'2022.0.0-u1a2b3c4d'`. It is made from the version that this action uses,
 * e.g. `'2022'` or `'18'`, and the URLs of the tool.
 *
 * The version is padded to three parts. `@actions/tool-cache` only performs an
 * exact lookup in `find()` for explicit semver versions. Anything else is treated
 * as a range and matched against cache directories that are named with explicit
 * semver versions, so a tool cached as `'2022'` would never be found again.
 *
 * A short hash of the URLs follows as a prerelease, so that a tool cached for
 * other URLs is not found. It can't be build metadata (`+`), which
 * `@actions/tool-cache` removes. The `u` keeps the version valid when the hash has
 * only digits, because semver doesn't allow a number with a leading zero there.
 * The hash is short because it adds to the length of Windows paths.
 *
 * @param {string} version
 * @param {string[]} urls The URLs that this action has for the tool
 * @returns {string}
 */
export function toCacheVersion(version: string, urls: string[]): string {
    const parts = version.split('.');
    while (parts.length < 3) {
        parts.push('0');
    }
    const hash = createHash('sha256').update(urls.join('\n')).digest('hex').slice(0, 8);
    return `${parts.join('.')}-u${hash}`;
}

/**
 * Get the URLs that the install media of a SQL Server version comes from, to find
 * and store the media in the tool cache.
 *
 * @param {VersionConfig} config
 * @returns {string[]}
 */
export function getMediaUrls(config: VersionConfig): string[] {
    return [config.sseiUrl, config.exeUrl, config.boxUrl].filter((url) => url !== undefined);
}

/**
 * Find a tool previously added to the tool cache with `cacheToolDir()` or
 * `cacheToolFile()` for the same URLs.
 *
 * @param {string} tool
 * @param {string} version
 * @param {string[]} urls The URLs that this action has for the tool
 * @param {string} [arch]
 * @returns {string} The path to the cached tool directory, or an empty string if not found
 */
export function findCachedTool(tool: string, version: string, urls: string[], arch?: string): string {
    return tc.find(tool, toCacheVersion(version, urls), arch);
}

/**
 * Add a directory to the tool cache.
 *
 * @param {string} sourceDir
 * @param {string} tool
 * @param {string} version
 * @param {string[]} urls The URLs that this action has for the tool, the same as for `findCachedTool()`
 * @param {string} [arch]
 * @returns {Promise<string>} The path to the cached tool directory
 */
export function cacheToolDir(sourceDir: string, tool: string, version: string, urls: string[], arch?: string): Promise<string> {
    return tc.cacheDir(sourceDir, tool, toCacheVersion(version, urls), arch);
}

/**
 * Add a file to the tool cache as `targetFile`.
 *
 * @param {string} sourceFile
 * @param {string} targetFile
 * @param {string} tool
 * @param {string} version
 * @param {string[]} urls The URLs that this action has for the tool, the same as for `findCachedTool()`
 * @param {string} [arch]
 * @returns {Promise<string>} The path to the cached tool directory
 */
export function cacheToolFile(sourceFile: string, targetFile: string, tool: string, version: string, urls: string[], arch?: string): Promise<string> {
    return tc.cacheFile(sourceFile, targetFile, tool, toCacheVersion(version, urls), arch);
}
