import { quoteWindowsArgument } from './windows-args.ts';

/**
 * The instance name that SQL Server uses for the default instance.
 */
export const DEFAULT_INSTANCE = 'MSSQLSERVER';

/**
 * A switch from the install-arguments input.
 */
export interface SetupSwitch {
    /** The name in upper case, eg: "FEATURES", or an empty string for text before the first switch. */
    name: string;
    /** The switch and its values, exactly as they were given. */
    text: string;
}

/**
 * The default switches that a switch from install-arguments replaces, when that isn't only the one with its own name.
 */
const REPLACES = new Map<string, string[]>([
    // the different names of the quiet modes
    ...['Q', 'QUIET', 'QS', 'QUIETSIMPLE'].map((name): [string, string[]] => [name, ['Q']]),
    // setup ignores the source of the updates if the action turns them off
    ['UPDATESOURCE', ['UPDATESOURCE', 'UPDATEENABLED']],
]);

/**
 * Get the name of a setup switch, eg: "FEATURES" for "/FEATURES=SQLEngine". Double quotes can also be around the whole
 * switch, and Windows removes them before setup gets it, so ignore them.
 *
 * @param {string} text
 * @returns {string | undefined} The name in upper case, undefined if the text isn't a switch
 */
function getSwitchName(text: string): string | undefined {
    return text.replaceAll('"', '').match(/^[/-]([^=\s]+)/)?.[1].toUpperCase();
}

/**
 * Split a command line at the spaces outside double quotes, as Windows does, but keep the quotes and backslashes.
 *
 * @param {string} commandLine
 * @returns {string[]}
 */
function splitArguments(commandLine: string): string[] {
    const args: string[] = [];
    let current = '';
    let quoted = false;
    let backslashes = 0;
    for (const char of commandLine) {
        if (!quoted && /[ \t]/.test(char)) {
            if (current) {
                args.push(current);
            }
            current = '';
        } else {
            // a double quote after an odd number of backslashes is part of the value
            if (char === '"' && backslashes % 2 === 0) {
                quoted = !quoted;
            }
            current += char;
        }
        backslashes = char === '\\' ? backslashes + 1 : 0;
    }
    return current ? [...args, current] : args;
}

/**
 * Split the install-arguments input into switches. A line can have more than one switch, and a switch can have more
 * than one value, eg: /SQLSYSADMINACCOUNTS="Contoso\John" "Contoso\Mary".
 *
 * @param {string[]} lines
 * @returns {SetupSwitch[]}
 */
export function parseInstallArguments(lines: string[]): SetupSwitch[] {
    const switches: SetupSwitch[] = [];
    for (const text of splitArguments(lines.join(' '))) {
        const name = getSwitchName(text);
        if (name === 'SAPWD') {
            throw new Error('Set the SA password with the sa-password input, not with /SAPWD in install-arguments');
        }
        const last = switches.at(-1);
        if (name === undefined && last) {
            last.text += ` ${text}`;
        } else {
            switches.push({ name: name ?? '', text });
        }
    }
    return switches;
}

/**
 * Combine the arguments of the action with the switches from install-arguments. A switch from install-arguments
 * replaces the argument of the action that has the same name.
 *
 * @param {string[]} defaults
 * @param {SetupSwitch[]} switches
 * @returns {string[]}
 */
export function combineArguments(defaults: string[], switches: SetupSwitch[]): string[] {
    const replaced = new Set(switches.flatMap(({ name }) => REPLACES.get(name) ?? [name]));
    return [
        ...defaults.filter((arg) => !replaced.has(getSwitchName(arg)!)),
        ...switches.map(({ text }) => text),
    ];
}

/**
 * Get the name of the instance that setup installs.
 *
 * @param {SetupSwitch[]} switches The switches from install-arguments
 * @returns {string}
 */
export function getInstanceName(switches: SetupSwitch[]): string {
    const [, value = ''] = switches.findLast(({ name }) => name === 'INSTANCENAME')?.text.match(/=(.*)$/) ?? [];
    return value.replaceAll('"', '').trim() || DEFAULT_INSTANCE;
}

export interface SetupOptions {
    /** The name of the Administrators group on this Windows. */
    administrators: string;
    collation: string;
    password: string;
}

/**
 * Get the arguments that the action gives to every SQL Server setup. Setup gets them verbatim, so quote the values.
 *
 * @param {SetupOptions} options
 * @returns {string[]}
 */
export function getDefaultArguments({ administrators, collation, password }: SetupOptions): string[] {
    return [
        '/q',
        '/ACTION=Install',
        '/FEATURES=SQLEngine', //,FullText,RS,Tools
        `/INSTANCENAME=${DEFAULT_INSTANCE}`,
        // '/SQLSVCACCOUNT="NT SERVICE\\MSSQLSERVER"',
        `/SQLSYSADMINACCOUNTS=${quoteWindowsArgument(administrators)}`,
        '/TCPENABLED=1',
        '/NPENABLED=0',
        `/SQLCOLLATION=${quoteWindowsArgument(collation)}`,
        '/SECURITYMODE=SQL',
        `/SAPWD=${quoteWindowsArgument(password)}`,
        '/IACCEPTSQLSERVERLICENSETERMS',
    ];
}
