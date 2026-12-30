import { quoteWindowsArgument } from './windows-args.ts';

export interface SetupOptions {
    instanceName: string;
    collation: string;
    password: string;
}

/**
 * Get the arguments that the action gives to every SQL Server setup. Setup gets them verbatim, so quote the values.
 *
 * @param {SetupOptions} options
 * @returns {string[]}
 */
export function getDefaultArguments({ instanceName, collation, password }: SetupOptions): string[] {
    return [
        '/q',
        '/ACTION=Install',
        '/FEATURES=SQLEngine', //,FullText,RS,Tools
        `/INSTANCENAME=${instanceName}`,
        // '/SQLSVCACCOUNT="NT SERVICE\\MSSQLSERVER"',
        '/SQLSYSADMINACCOUNTS="BUILTIN\\ADMINISTRATORS"',
        '/TCPENABLED=1',
        '/NPENABLED=0',
        `/SQLCOLLATION=${quoteWindowsArgument(collation)}`,
        '/SECURITYMODE=SQL',
        `/SAPWD=${quoteWindowsArgument(password)}`,
        '/IACCEPTSQLSERVERLICENSETERMS',
    ];
}
