import { basename, dirname, join as joinPaths } from 'node:path';
import { readFile } from 'node:fs/promises';
import * as core from '@actions/core';
import * as exec from '@actions/exec';
import { decodeLogFile } from './log-file.ts';
import { combineArguments, getDefaultArguments, getInstanceName, parseInstallArguments } from './setup-args.ts';
import { findCachedTool, getMediaUrls } from './tool-cache.ts';
import { type VersionConfig, VERSIONS } from './versions.ts';
import {
    downloadBoxInstaller,
    downloadExeInstaller,
    downloadSseiInstaller,
    downloadUpdateInstaller,
    findAdministratorsGroup,
    findInstanceDirArgs,
    gatherErrorLogs,
    gatherInputs,
    gatherSummaryFiles,
    getOsVersion,
    waitForDatabase,
} from './utils.ts';
import { quoteWindowsArgument } from './windows-args.ts';
import installNativeClient from './install-native-client.ts';
import installOdbc from './install-odbc.ts';

/**
 * Attempt to load the installer from the tool-cache, otherwise, fetch it.
 *
 * @param {VersionConfig} config
 * @returns {string} The path to the installer
 */
function findOrDownloadTool(config: VersionConfig): Promise<string> {
    const toolPath = findCachedTool('sqlserver', config.version, getMediaUrls(config));
    if (toolPath) {
        core.info(`Found in cache @ ${toolPath}`);
        return Promise.resolve(joinPaths(toolPath, 'setup.exe'));
    } else if (config.sseiUrl) {
        return downloadSseiInstaller(config);
    } else if (config.boxUrl) {
        return downloadBoxInstaller(config);
    }
    return downloadExeInstaller(config);
}

function findOrDownloadUpdates(config: VersionConfig): Promise<string> {
    // the URL is the same for every update of a SQL Server version, so the first update that is cached is reused
    const toolPath = findCachedTool('sqlupdate', config.version, [config.updateUrl!]);
    if (toolPath) {
        core.info(`Found in cache @ ${toolPath}`);
        return Promise.resolve(joinPaths(toolPath, 'sqlupdate.exe'));
    }
    return downloadUpdateInstaller(config);
}

/**
 * Find log files to output. This runs after the installation, so failing to find them must not hide its outcome.
 *
 * @param {string} description
 * @param {() => Promise<string[]>} find
 * @returns {Promise<string[]>} The file paths, empty if they couldn't be found
 */
async function findLogFiles(description: string, find: () => Promise<string[]>): Promise<string[]> {
    try {
        return await find();
    } catch (error) {
        const reason = error instanceof Error ? error.message : String(error);
        core.warning(`Unable to find ${description}: ${reason}`);
        return [];
    }
}

export default async function install() {
    let threw = false;
    const {
        version,
        password,
        collation,
        installArgs,
        wait,
        skipOsCheck,
        nativeClientVersion,
        odbcVersion,
        installUpdates,
    } = gatherInputs();
    const switches = parseInstallArguments(installArgs);
    // we only support windows for now. But allow crazy people to skip this check if they like...
    if (!skipOsCheck && core.platform.platform !== 'win32') {
        throw new Error(`setup-sqlserver only supports Windows runners, got: ${core.platform.platform}`);
    }
    if (!VERSIONS.has(version)) {
        throw new Error(`Unsupported SQL Version, supported versions are ${Array.from(VERSIONS.keys()).join(', ')}, got: ${version}`);
    }
    const config = VERSIONS.get(version)!;
    // finding the OS version takes seconds, so only do it for a check that needs it
    const osVersion = config.osSupport && !skipOsCheck ? await getOsVersion() : null;
    // try to fail fast if the OS is not supported
    if (config.osSupport) {
        const { min, max } = config.osSupport;
        // allow checks to be skipped
        if (skipOsCheck) {
            core.info('Skipping OS checks');
        } else if (!osVersion) {
            core.notice('Unable to determine OS version, continuing tentatively');
        } else if ((min && min > osVersion.serverVersion) || (max && max < osVersion.serverVersion)) {
            // construct a helpful error
            let message = 'Please use ';
            if (min) {
                message += `windows-${min}`;
            }
            if (max) {
                if (min) {
                    message += ' to ';
                }
                message += `windows-${max}`;
            }
            message += '.';
            throw new Error(`${osVersion.name} is not supported for SQL Server ${version}. ${message} Alternatively, set skip-os-check to attempt the installation anyway.`);
        }
    }
    // every version is built for x64, and Windows on ARM64 emulates that, but setup of most versions fails there. An x64
    // runner is emulated there too, and its Node reports x64, but the processor's name still starts with "ARM"
    const isArm64 = core.platform.arch === 'arm64' || /^ARM/i.test(process.env.PROCESSOR_IDENTIFIER ?? '');
    if (!skipOsCheck && isArm64) {
        if (!config.installsOnArm64) {
            throw new Error(`SQL Server ${version} can't be installed on an ARM64 machine. Please use a runner on an x64 machine. Alternatively, set skip-os-check to attempt the installation anyway.`);
        }
        core.notice(`Microsoft doesn't support SQL Server on ARM64, continuing tentatively with SQL Server ${version}`);
    }
    if (nativeClientVersion) {
        await core.group('Installing SQL Native Client', () => installNativeClient(nativeClientVersion));
    }
    if (odbcVersion) {
        await core.group('Installing ODBC', () => installOdbc(odbcVersion));
    }
    // Initial checks complete - fetch the installer
    const toolPath = await core.group(`Fetching install media for ${version}`, () => findOrDownloadTool(config));
    // without an update from the action, setup would search Microsoft Update itself
    let updateArgs = config.noUpdateSwitch ? [] : ['/UPDATEENABLED=0'];
    if (installUpdates) {
        if (!config.updateUrl) {
            core.info('Skipping update installation - version not supported');
        } else {
            const updatePath = await core.group(`Fetching cumulative updates for ${version}`, async () => {
                try {
                    return await findOrDownloadUpdates(config);
                } catch (error) {
                    const reason = error instanceof Error ? error.message : String(error);
                    core.warning(`Unable to download cumulative updates; installing without updates. ${reason}`);
                    return '';
                }
            });
            if (updatePath) {
                updateArgs = ['/UPDATEENABLED=1', `/UpdateSource=${quoteWindowsArgument(dirname(updatePath))}`];
            }
        }
    }
    const instanceName = getInstanceName(switches);
    // move the instance off the default volume if SQL Server can't use it
    const instanceDirArgs = await findInstanceDirArgs(switches.map(({ name }) => name));
    try {
        const setupArgs = combineArguments([
            ...getDefaultArguments({ administrators: await findAdministratorsGroup(), collation, password }),
            ...instanceDirArgs,
            ...(config.installArgs ?? []),
            ...updateArgs,
        ], switches);
        const exitCode = await core.group('Installing SQL Server', () => exec.exec(`"${toolPath}"`, setupArgs, {
            windowsVerbatimArguments: true,
            ignoreReturnCode: true,
        }));
        // 3010 means setup succeeded but requested a reboot, which isn't possible mid-job. Carry on,
        // but treat a failed readiness check as fatal since the instance may need that reboot.
        const rebootRequired = exitCode === 3010;
        if (rebootRequired) {
            core.warning('SQL Server setup succeeded but requested a reboot (exit code 3010); continuing without rebooting');
        } else if (exitCode !== 0) {
            throw new Error(`SQL Server setup failed with exit code ${exitCode}`);
        }
        // set outputs
        core.setOutput('sa-password', password);
        core.setOutput('instance-name', instanceName);
        if (wait) {
            const readiness = await core.group('Waiting for database', () => waitForDatabase(password, instanceName));
            if (readiness.status === 'unavailable') {
                if (rebootRequired) {
                    throw new Error(`Unable to check that the database is ready after setup requested a reboot (exit code 3010) that could not be performed, because sqlcmd could not run: ${readiness.reason}`);
                }
                core.warning(`Skipping the readiness check because sqlcmd could not run: ${readiness.reason}`);
            } else if (readiness.status === 'not-ready') {
                if (rebootRequired) {
                    throw new Error(`Database not ready after ${readiness.attempts} attempts; setup requested a reboot (exit code 3010) that could not be performed`);
                }
                core.warning(`Database not ready after ${readiness.attempts} attempts, moving on`);
            }
        }
        core.info(`SQL Server ${version} installed`);
    } catch (e) {
        threw = true;
        throw e;
    } finally {
        // For information purposes, output the summary.txt file
        // if there was an error, then also fetch the detail.txt file and the instance's error logs (which
        // record why the database engine failed to start) and output those too
        const withDetail = threw || core.isDebug();
        const files = await findLogFiles('SQL Server setup logs', () => gatherSummaryFiles(withDetail));
        if (withDetail) {
            files.push(...await findLogFiles('SQL Server error logs', () => gatherErrorLogs(instanceName)));
        }
        // read the files in parallel, a file that can't be read must not hide the outcome of the install
        const contents = await Promise.all(files.map((path) => readFile(path).then((content): [string, Buffer] => {
            return [path, content];
        }, (error: unknown) => {
            const reason = error instanceof Error ? error.message : String(error);
            core.warning(`Unable to read ${path}: ${reason}`);
        })));
        // output the files sequentially
        contents.filter((read) => read !== undefined).forEach(([file, content]) => {
            core.startGroup(basename(file));
            core.info(decodeLogFile(content));
            core.endGroup();
        });
    }
}
