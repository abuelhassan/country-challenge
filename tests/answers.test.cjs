const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const html = fs.readFileSync(path.join(__dirname, '../index.html'), 'utf8');
const answerSource = html.slice(html.indexOf('    function norm('), html.indexOf('    // ─── Spotlight state'));
const {norm: normalizeAnswer, buildAnswerLookup, findAnswer} = vm.runInNewContext(
    answerSource + '\n({norm, buildAnswerLookup, findAnswer})'
);
const world = JSON.parse(fs.readFileSync(path.join(__dirname, '../countries_merged.geojson'), 'utf8'));
const countries = world.features.filter(({properties}) => properties.game_name).map(({id, properties}) =>
    ({id, name: properties.game_name, alts: properties.alts})
);
const answers = buildAnswerLookup(countries);

function matchAnswer(answer) {
    return findAnswer(answers, normalizeAnswer(answer))?.name;
}

test('every playable entry has an Arabic answer and all aliases resolve without collisions', () => {
    for (const {name, alts: aliases} of countries) {
        assert.ok(aliases.some(alias => /\p{Script=Arabic}/u.test(alias)), name);
        for (const answer of [name, ...aliases]) {
            const key = normalizeAnswer(answer);
            assert.ok(key, name);
            assert.equal(matchAnswer(answer), name, answer);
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
    for (const [answer, name] of cases) assert.equal(matchAnswer(answer), name, answer);
});

test('Arabic answers can omit a leading definite article', () => {
    const cases = [
        ['المكسيك', 'مكسيك', 'Mexico'],
        ['الأردن', 'أردن', 'Jordan'],
        ['السعودية', 'سعوديه', 'Saudi Arabia'],
        ['الولايات المتحدة', 'وِلَايَات ٱلْمُتَّحِدَة', 'United States of America'],
    ];
    for (const [full, withoutArticle, name] of cases) {
        assert.equal(matchAnswer(full), name, full);
        assert.equal(matchAnswer(withoutArticle), name, withoutArticle);
    }
    assert.equal(matchAnswer('المانيا'), 'Germany');
    assert.equal(matchAnswer('البانيا'), 'Albania');
    assert.equal(matchAnswer('مانيا'), undefined);
    assert.equal(matchAnswer('بانيا'), undefined);
});

test('the Arabic Philippines spelling فيليبين is an exact match with or without the article', () => {
    for (const answer of ['فيليبين', 'الفيليبين']) {
        assert.equal(answers.get(normalizeAnswer(answer))?.name, 'Philippines');
    }
});

test('explicit answers take precedence over inferred article variants', () => {
    const explicit = {name: 'Explicit', alts: ['مكسيك']};
    const withArticle = {name: 'With article', alts: ['المكسيك']};
    const lookup = buildAnswerLookup([explicit, withArticle]);
    assert.equal(lookup.get(normalizeAnswer('مكسيك')), explicit);
    assert.equal(lookup.get(normalizeAnswer('المكسيك')), withArticle);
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
    for (const [answer, name] of cases) assert.equal(matchAnswer(answer), name, answer);
    assert.equal(matchAnswer('كوريا'), undefined);
});

test('English names and aliases still use the existing matching rules', () => {
    const cases = [
        ['  CÔTE   D’IVOIRE ', 'Ivory Coast'],
        ['Sao tome', 'São Tomé and Príncipe'],
        ['Timor–Leste', 'Timor-Leste'],
        ['u.s.a.', 'United States of America'],
        [' hong kong ', 'Hong Kong'],
    ];
    for (const [answer, name] of cases) assert.equal(matchAnswer(answer), name, answer);
});

test('English and Arabic answers tolerate one edit after normalization', () => {
    const cases = [
        ['Phillippines', 'Philippines'],
        ['Philipines', 'Philippines'],
        ['Philippinas', 'Philippines'],
        ['Philippnies', 'Philippines'],
        ['المكسك', 'Mexico'],
        ['هونغ كوننغ', 'Hong Kong'],
        ['هُونغ كُـونْك', 'Hong Kong'],
        ['هونغ كنوغ', 'Hong Kong'],
    ];
    for (const [answer, name] of cases) assert.equal(matchAnswer(answer), name, answer);
});

test('long English and Arabic guesses tolerate two edits', () => {
    assert.equal(matchAnswer('Phillipines'), 'Philippines');
    assert.equal(matchAnswer('هونه كونو'), 'Hong Kong');
    const country = {id: 'sample', name: 'Sampleabc', alts: []};
    const lookup = buildAnswerLookup([country]);
    assert.equal(findAnswer(lookup, normalizeAnswer('Sampleca')), country);
});

test('the two-edit limit starts at six letters', () => {
    const country = {id: 'sample', name: 'Sample', alts: []};
    const lookup = buildAnswerLookup([country]);
    assert.equal(findAnswer(lookup, normalizeAnswer('Samzlu')), country);
    assert.equal(findAnswer(lookup, normalizeAnswer('Samzl')), undefined);
    assert.equal(findAnswer(lookup, normalizeAnswer('Sampl')), country);
});

test('long English and Arabic guesses tolerate three edits', () => {
    assert.equal(matchAnswer('Phlippnez'), 'Philippines');
    assert.equal(matchAnswer('phillipnes'), 'Philippines');
    assert.equal(matchAnswer('قاراخستام'), 'Kazakhstan');
});

test('three edits require nine letters in both the guess and the matching alias', () => {
    const country = {id: 'sample', name: 'Abcd Efghi', alts: ['Defghijk']};
    const lookup = buildAnswerLookup([country]);
    assert.equal(findAnswer(lookup, normalizeAnswer('Xbcd Yfghz')), country);
    assert.equal(findAnswer(lookup, normalizeAnswer('Xbcd Zfgh')), undefined);
    assert.equal(findAnswer(lookup, normalizeAnswer('Xefzhijkl')), undefined);
});

test('short aliases, ambiguous guesses, and more than three edits do not get corrected', () => {
    for (const guess of ['Egyp', 'Nigeri', 'Phxlyppinaz', 'مص', 'هونه كونوب']) {
        assert.equal(matchAnswer(guess), undefined, guess);
    }
});

test('exact answers take priority and fuzzy matches count distinct countries', () => {
    const first = {id: 'first', name: 'Sampleland', alts: ['Samplelond']};
    const second = {id: 'second', name: 'Samplelind', alts: []};
    const lookup = buildAnswerLookup([first, second]);
    assert.equal(findAnswer(lookup, normalizeAnswer('Sampleland')), first);
    assert.equal(findAnswer(lookup, normalizeAnswer('Samplelan')), first);
    assert.equal(findAnswer(lookup, normalizeAnswer('Samplelend')), undefined);
    assert.equal(findAnswer(lookup, normalizeAnswer('Samplolend')), undefined);
    assert.equal(findAnswer(lookup, normalizeAnswer('Samplolanz')), first);
    assert.equal(findAnswer(lookup, normalizeAnswer('Samplolenz')), undefined);
    assert.equal(findAnswer(buildAnswerLookup([first]), normalizeAnswer('Samplelend')), first);
});
