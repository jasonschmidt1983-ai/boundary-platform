import test from 'node:test';
import assert from 'node:assert/strict';
import {buildName,isNewer} from '../src/updateCheck.js';
test('finds the build name in a page or a script address',()=>{
 assert.equal(buildName('<script type="module" crossorigin src="./assets/index-BV_u0-Jr.js"></script>'),'assets/index-BV_u0-Jr.js');
 assert.equal(buildName('https://example.test/app/assets/index-AAA.js'),'assets/index-AAA.js');
 assert.equal(buildName('/src/main.jsx'),null);assert.equal(buildName(undefined),null);
});
test('only a different, known build counts as an update',()=>{
 assert.equal(isNewer('a','b'),true);assert.equal(isNewer('a','a'),false);
 assert.equal(isNewer(null,'b'),false);assert.equal(isNewer('a',null),false);
});
