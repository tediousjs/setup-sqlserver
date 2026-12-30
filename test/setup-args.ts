import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { combineArguments, getDefaultArguments, getInstanceName, parseInstallArguments } from '../src/setup-args.ts';

const defaults = getDefaultArguments({ administrators: 'BUILTIN\\Administrators', collation: 'Latin1_General_CI_AS', password: 'secret' });
const combine = (lines: string[], extra: string[] = []) => combineArguments([...defaults, ...extra], parseInstallArguments(lines));

describe('setup-args', () => {
    describe('.getDefaultArguments()', () => {
        it('quotes the values', () => {
            const args = getDefaultArguments({ administrators: 'BUILTIN\\Administrateurs', collation: 'A B', password: 'a "b\\' });
            assert.ok(args.includes('/SQLSYSADMINACCOUNTS="BUILTIN\\Administrateurs"'));
            assert.ok(args.includes('/SQLCOLLATION="A B"'));
            assert.ok(args.includes('/SAPWD="a \\"b\\\\"'));
        });
    });
    describe('.parseInstallArguments()', () => {
        for (const [description, lines, expected] of [
            ['no arguments', [], []],
            ['an empty line', ['', '  '], []],
            ['one switch on each line', ['/A=1', '/B'], [['A', '/A=1'], ['B', '/B']]],
            ['more than one switch on a line', ['/A=1  /B=2\t/c'], [['A', '/A=1'], ['B', '/B=2'], ['C', '/c']]],
            ['a switch that starts with a hyphen', ['-Features=RS'], [['FEATURES', '-Features=RS']]],
            ['spaces and slashes in quotes', ['/A="x /B=2" /C'], [['A', '/A="x /B=2"'], ['C', '/C']]],
            ['more than one value', ['/SQLSYSADMINACCOUNTS="C\\John" "C\\Mary" /B'], [['SQLSYSADMINACCOUNTS', '/SQLSYSADMINACCOUNTS="C\\John" "C\\Mary"'], ['B', '/B']]],
            ['a value on the next line', ['/A="1"', '"2"'], [['A', '/A="1" "2"']]],
            ['an escaped double quote', ['/A="x\\" /B" /C'], [['A', '/A="x\\" /B"'], ['C', '/C']]],
            ['an escaped backslash before the closing quote', ['/A="D:\\\\" /B'], [['A', '/A="D:\\\\"'], ['B', '/B']]],
            ['a switch with quotes around all of it', ['/A=1 "/B=x y" /"C"=2'], [['A', '/A=1'], ['B', '"/B=x y"'], ['C', '/"C"=2']]],
            ['at spaces and tabs only', ['/A=1\u00a02'], [['A', '/A=1\u00a02']]],
            ['text before the first switch', ['oops /A'], [['', 'oops'], ['A', '/A']]],
        ] as [string, string[], [string, string][]][]) {
            it(`splits ${description}`, () => {
                assert.deepEqual(parseInstallArguments(lines), expected.map(([name, text]) => ({ name, text })));
            });
        }
        for (const line of ['/SAPWD=hunter2', '/sapwd="hunter2"', '-SAPWD=hunter2', '/A=1 /SAPWD=hunter2', '"/SAPWD=hunter2"', '/"SAPWD"=hunter2']) {
            it(`rejects the SA password without showing it: ${line.replace('hunter2', '...')}`, () => {
                assert.throws(() => parseInstallArguments([line]), {
                    message: 'Set the SA password with the sa-password input, not with /SAPWD in install-arguments',
                });
            });
        }
        it('accepts other switches with a similar name', () => {
            assert.equal(parseInstallArguments(['/SAPWDX=1', '/A="/SAPWD=x"']).length, 2);
        });
    });
    describe('.getInstanceName()', () => {
        for (const [lines, expected] of [
            [[], 'MSSQLSERVER'],
            [['/INSTANCEID=X /FEATURES=SQLEngine'], 'MSSQLSERVER'],
            [['/INSTANCENAME=SQL2022'], 'SQL2022'],
            [['/InstanceName="Sql2022" /A'], 'Sql2022'],
            [['"/INSTANCENAME=SQL2022"'], 'SQL2022'],
            [['/INSTANCENAME=SQL2022 "/SQLSVCACCOUNT=NT AUTHORITY\\Network Service"'], 'SQL2022'],
            [['/INSTANCENAME=ONE', '/INSTANCENAME=TWO'], 'TWO'],
            [['/INSTANCENAME='], 'MSSQLSERVER'],
            [['/INSTANCENAME'], 'MSSQLSERVER'],
        ] as [string[], string][]) {
            it(`gives ${expected} for ${JSON.stringify(lines)}`, () => {
                assert.equal(getInstanceName(parseInstallArguments(lines)), expected);
            });
        }
    });
    describe('.combineArguments()', () => {
        it('adds switches that the action does not set', () => {
            assert.deepEqual(combine(['/SQLTEMPDBFILECOUNT=4']), [...defaults, '/SQLTEMPDBFILECOUNT=4']);
        });
        it('replaces a default with the same name, in any case', () => {
            const args = combine(['/features=SQLEngine,FullText', '-TCPENABLED=0']);
            assert.deepEqual(args.filter((arg) => /features|tcpenabled/i.test(arg)), ['/features=SQLEngine,FullText', '-TCPENABLED=0']);
            assert.equal(args.length, defaults.length);
        });
        it('replaces a default with a switch that has quotes around all of it', () => {
            assert.deepEqual(combine(['"/FEATURES=SQLEngine,FullText"']).filter((arg) => arg.includes('FEATURES')), ['"/FEATURES=SQLEngine,FullText"']);
        });
        it('keeps a default whose name only starts the same', () => {
            assert.ok(combine(['/INSTANCEID=X']).includes('/INSTANCENAME=MSSQLSERVER'));
        });
        for (const quiet of ['/qs', '/QUIET', '/QuietSimple', '/Q']) {
            it(`replaces /q with ${quiet}`, () => {
                assert.deepEqual(combine([quiet]).filter((arg) => /^\/q/i.test(arg)), [quiet]);
            });
        }
        const updates = ['/UPDATEENABLED=1', '/UpdateSource="C:\\cu"'];
        const updateArgs = (lines: string[], extra: string[]) => combine(lines, extra).filter((arg) => /^\/update/i.test(arg));
        it('keeps the update that the action downloaded', () => {
            assert.deepEqual(updateArgs([], updates), updates);
            assert.deepEqual(updateArgs(['/UpdateEnabled=True'], updates), ['/UpdateSource="C:\\cu"', '/UpdateEnabled=True']);
        });
        it('uses the update source of the user, also when the action turns updates off', () => {
            assert.deepEqual(updateArgs(['/UpdateSource="D:\\mine"'], updates), ['/UpdateSource="D:\\mine"']);
            assert.deepEqual(updateArgs(['/UpdateSource="D:\\mine"'], ['/UPDATEENABLED=0']), ['/UpdateSource="D:\\mine"']);
        });
    });
});
