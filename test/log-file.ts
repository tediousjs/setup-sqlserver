import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { decodeLogFile } from '../src/log-file.ts';

describe('log-file', () => {
    describe('.decodeLogFile()', () => {
        it('decodes UTF-16LE with a byte order mark', () => {
            assert.equal(decodeLogFile(Buffer.from('\ufeffSetup füllt', 'utf16le')), 'Setup füllt');
        });
        it('decodes UTF-8 with and without a byte order mark', () => {
            assert.equal(decodeLogFile(Buffer.from('Setup füllt')), 'Setup füllt');
            assert.equal(decodeLogFile(Buffer.from('\ufeffSetup füllt')), 'Setup füllt');
        });
        it('decodes an empty file', () => {
            assert.equal(decodeLogFile(Buffer.alloc(0)), '');
        });
    });
});
