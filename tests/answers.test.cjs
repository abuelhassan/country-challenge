const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const html = fs.readFileSync(path.join(__dirname, '../index.html'), 'utf8');
const [normalizationSource] = html.match(/^    function norm\([^\n]+\) \{[\s\S]*?^    \}/m);
const normalizeAnswer = vm.runInNewContext(normalizationSource + '\nnorm');
const world = JSON.parse(fs.readFileSync(path.join(__dirname, '../countries_merged.geojson'), 'utf8'));
const countries = world.features.filter(feature => feature.properties.game_name);
const answers = new Map(countries.flatMap(({properties}) =>
    [properties.game_name, ...properties.alts].map(answer => [normalizeAnswer(answer), properties.game_name])
));

test('every playable entry has an Arabic answer and all aliases resolve without collisions', () => {
    for (const {properties} of countries) {
        const {game_name: name, alts: aliases} = properties;
        assert.ok(aliases.some(alias => /\p{Script=Arabic}/u.test(alias)), name);
        for (const answer of [name, ...aliases]) {
            const key = normalizeAnswer(answer);
            assert.ok(key, name);
            assert.equal(answers.get(key), name, answer);
        }
    }
});

test('Arabic answers handle diacritics, letter variants, formatting, and spacing', () => {
    const cases = [
        ['\u061cهُونْـغ\u200c كُونْغ\u200f', 'Hong Kong'],
        ['هونجكونج', 'Hong Kong'],
        ['ألْـإِمَارَات', 'UAE'],
        ['ٱلمملكه العربيه السعوديه', 'Saudi Arabia'],
        ['سُورِیَا', 'Syria'],
        ['أفغانِستان', 'Afghanistan'],
        ['الکوىت', 'Kuwait'],
        ['سري-لانكا', 'Sri Lanka'],
        ['ﻣﺼﺮ', 'Egypt'],
    ];
    for (const [answer, name] of cases) assert.equal(answers.get(normalizeAnswer(answer)), name, answer);
});

test('Arabic names for distinct entries remain distinct', () => {
    const cases = [
        ['الكونغو', 'Congo'],
        ['الكونغو الديمقراطية', 'DRC'],
        ['الكونغو (كينشاسا)', 'DRC'],
        ['النيجر', 'Niger'],
        ['نيجيريا', 'Nigeria'],
        ['كوريا الجنوبية', 'South Korea'],
        ['كوريا الشمالية', 'North Korea'],
    ];
    for (const [answer, name] of cases) assert.equal(answers.get(normalizeAnswer(answer)), name, answer);
    assert.equal(answers.get(normalizeAnswer('كوريا')), undefined);
});

test('English names and aliases still use the existing matching rules', () => {
    const cases = [
        ['  CÔTE   D’IVOIRE ', 'Ivory Coast'],
        ['Sao tome', 'São Tomé and Príncipe'],
        ['Timor–Leste', 'Timor-Leste'],
        ['u.s.a.', 'United States of America'],
        [' hong kong ', 'Hong Kong'],
    ];
    for (const [answer, name] of cases) assert.equal(answers.get(normalizeAnswer(answer)), name, answer);
    assert.equal(answers.get(normalizeAnswer('hong kongg')), undefined);
});
