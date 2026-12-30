import { readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join as joinPaths } from 'node:path';
import * as core from '@actions/core';
import * as exec from '@actions/exec';
import { decodeLogFile } from '../log-file.ts';
import { cacheToolFile, findCachedTool } from '../tool-cache.ts';
import { Installer, type InstallerConfig } from './installer.ts';

export interface Urls {
    x64?: string;
    x86?: string;
}

export interface MsiInstallerConfig extends InstallerConfig {
    urls: Urls;
    appGuid?: string;
    extraArgs?: string[];
    silent?: boolean;
}

export class MsiInstaller extends Installer {
    private readonly urls: Urls;
    private readonly guid: string | undefined;
    private readonly silent: boolean;
    private readonly extraArgs: string[];
    constructor(config: MsiInstallerConfig) {
        super(config);
        this.urls = { ...config.urls };
        this.guid = config.appGuid;
        this.silent = config.silent ?? true;
        this.extraArgs = config.extraArgs ?? [];
    }

    private get installUrl(): string {
        const arch = this.getArch();
        if (this.urls[arch]) {
            return this.urls[arch];
        }
        return Object.values(this.urls).find((val) => val && typeof val === 'string');
    }

    /**
     * Print the log that Windows Installer wrote. A log that can't be read must not hide the outcome of the install.
     *
     * @param {string} path
     */
    private async printLog(path: string): Promise<void> {
        try {
            const log = decodeLogFile(await readFile(path));
            core.info(`Log of the ${this.name} installer (${path}):`);
            core.info(log);
        } catch (error) {
            const reason = error instanceof Error ? error.message : String(error);
            core.warning(`Unable to read the ${this.name} installer log: ${reason}`);
        }
    }

    public async install() {
        const arch = this.getArch();
        const urls = [this.installUrl];
        let path = findCachedTool(this.name, this.version, urls, arch);
        if (path) {
            core.info(`Found ${this.name} installer in cache @ ${path}`);
        } else {
            core.info(`Download ${this.name} installer from ${this.installUrl}`);
            path = await this.downloadInstaller(this.installUrl, '.msi').then((tmp) => {
                return cacheToolFile(tmp, `${this.name}.msi`, this.name, this.version, urls, arch);
            });
            core.info(`Downloaded ${this.name} installer to cache @ ${path}`);
        }
        path = joinPaths(path, `${this.name}.msi`);
        core.info('Running installer');
        const logPath = joinPaths(process.env.RUNNER_TEMP || tmpdir(), `${this.name}-${this.version}.log`);
        const args: string[] = [
            '/norestart',
            '/l*v',
            `"${logPath}"`,
            '/i',
            `"${path}"`,
        ];
        if (this.guid) {
            args.push(`APPGUID={${this.guid}}`);
        }
        if (this.extraArgs.length) {
            args.push(...this.extraArgs);
        }
        if (this.silent) {
            args.unshift('/passive');
        }
        const exitCode = await exec.exec('msiexec', args, {
            windowsVerbatimArguments: true,
            ignoreReturnCode: true,
        });
        const failed = exitCode !== 0 && exitCode !== 3010;
        if (failed || core.isDebug()) {
            await this.printLog(logPath);
        }
        if (failed) {
            throw new Error(`${this.name} installer failed with exit code ${exitCode}`);
        }
        if (exitCode === 3010) {
            // the install succeeded, but Windows must replace files in use at the next restart, which isn't possible
            // mid-job
            core.warning(`${this.name} installer succeeded but requested a reboot (exit code 3010); continuing without rebooting, but later installers can fail until the runner restarts`);
        }
        core.info('Install complete');
    }
}
