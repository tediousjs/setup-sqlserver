/**
 * Decode the contents of a log file. SQL Server writes its error logs as UTF-16LE, and so does Windows Installer, but
 * SQL Server setup doesn't. Use the byte order mark to pick the encoding.
 *
 * @param {Buffer} content
 * @returns {string}
 */
export function decodeLogFile(content: Buffer): string {
    const encoding = content[0] === 0xff && content[1] === 0xfe ? 'utf-16le' : 'utf-8';
    return new TextDecoder(encoding).decode(content);
}
