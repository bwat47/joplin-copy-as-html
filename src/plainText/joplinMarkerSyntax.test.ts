import type { Nodes, Paragraph, Root } from 'mdast';
import remarkGfm from 'remark-gfm';
import remarkParse from 'remark-parse';
import { unified } from 'unified';

import { addJoplinMarkerSyntax } from './joplinMarkerSyntax';

const TAGS: Partial<Record<Nodes['type'], string>> = {
    insert: 'ins',
    mark: 'mark',
    superscript: 'sup',
    subscript: 'sub',
    delete: 's',
    emphasis: 'em',
    strong: 'strong',
};

/** Serializes inline mdast as HTML-like markup so expectations read like Joplin's rendered output. */
function serialize(node: Nodes): string {
    if (node.type === 'text') return node.value;
    if (node.type === 'inlineCode') return `<code>${node.value}</code>`;

    const children = 'children' in node ? node.children.map((child) => serialize(child)).join('') : '';
    const tag = TAGS[node.type];
    return tag ? `<${tag}>${children}</${tag}>` : children;
}

function parseInline(markdown: string): string {
    const processor = unified().use(remarkParse).use(remarkGfm, { singleTilde: false });
    addJoplinMarkerSyntax(processor);
    const root = processor.runSync(processor.parse(markdown)) as Root;
    const paragraph = root.children[0] as Paragraph;
    return serialize(paragraph);
}

// Expected values match Joplin's markdown-it-ins/-mark/-sup/-sub output.
describe('addJoplinMarkerSyntax', () => {
    describe('insert (++)', () => {
        test.each([
            ['In C++, x++ increments x.', 'In C++, x++ increments x.'],
            ['In C\\\\++, x\\\\++ increments x.', 'In C\\<ins>, x\\</ins> increments x.'],
            ['In C\\\\++, x++ increments x.', 'In C\\<ins>, x</ins> increments x.'],
            ['In C++, x\\\\++ increments x.', 'In C++, x\\++ increments x.'],
            ['C\\+\\+, x\\+\\+ y', 'C++, x++ y'],
            ['\\++a++', '++a++'],
            ['a++b++c', 'a<ins>b</ins>c'],
            ['x ++ y ++ z', 'x ++ y ++ z'],
            ['++++a++++', '<ins><ins>a</ins></ins>'],
            ['a++++b', 'a++++b'],
            ['++a\nb++', '<ins>a\nb</ins>'],
            ['**++a++**', '<strong><ins>a</ins></strong>'],
            ['++**a**++', '<ins><strong>a</strong></ins>'],
            ['++a *b++ c*', '<ins>a *b</ins> c*'],
            ['*a ++b* c++', '<em>a ++b</em> c++'],
            ['++a ==b++ c==', '<ins>a ==b</ins> c=='],
            [':+1: ok', ':+1: ok'],
        ])('%j -> %j', (markdown, expected) => {
            expect(parseInline(markdown)).toBe(expected);
        });

        it('keeps the leftover marker of an odd run as literal text', () => {
            // markdown-it renders `+<ins>a</ins>+`; the plain text is the same.
            expect(parseInline('+++a+++')).toBe('<ins>+a</ins>+');
        });
    });

    describe('mark (==)', () => {
        test.each([
            ['a==b==c', 'a<mark>b</mark>c'],
            ['x == y == z', 'x == y == z'],
            ['if a==b, c==d', 'if a<mark>b, c</mark>d'],
            ['C==, x== y', 'C==, x== y'],
            ['==a==b==', '<mark>a</mark>b=='],
            ['== a ==', '== a =='],
            ['\\\\==x==', '\\<mark>x</mark>'],
            ['\\==x==', '==x=='],
            ['=====', '====='],
            ['a====b', 'a====b'],
            ['(====)', '(====)'],
            ['a======b', 'a======b'],
            ['a====b====c', 'a<mark><mark>b</mark></mark>c'],
            ['`a==b==`', '<code>a==b==</code>'],
        ])('%j -> %j', (markdown, expected) => {
            expect(parseInline(markdown)).toBe(expected);
        });
    });

    describe('superscript (^)', () => {
        test.each([
            ['2^10^', '2<sup>10</sup>'],
            ['a^b c^', 'a^b c^'],
            ['a^b\\ c^', 'a<sup>b c</sup>'],
            ['x^2 + y^2', 'x^2 + y^2'],
            ['x^2^ + y^2^', 'x<sup>2</sup> + y<sup>2</sup>'],
            ['a\\\\^b^', 'a\\<sup>b</sup>'],
            ['a\\^b^', 'a^b^'],
            ['a^b\\^c^', 'a<sup>b^c</sup>'],
            ['^^', '^^'],
            ['C^, x^ y', 'C^, x^ y'],
            ['2^^3^^', '2^<sup>3</sup>^'],
            ['^^^a^', '^^<sup>a</sup>'],
            ['^*a*^', '<sup>*a*</sup>'],
            ['^a~b~^', '<sup>a~b~</sup>'],
        ])('%j -> %j', (markdown, expected) => {
            expect(parseInline(markdown)).toBe(expected);
        });
    });

    describe('subscript (~)', () => {
        test.each([
            ['H~2~O', 'H<sub>2</sub>O'],
            ['a~b c~', 'a~b c~'],
            ['a~b\\ c~', 'a<sub>b c</sub>'],
            ['x~1 + y~2', 'x~1 + y~2'],
            ['~x~ and ~y~', '<sub>x</sub> and <sub>y</sub>'],
            ['a\\\\~b~', 'a\\<sub>b</sub>'],
            ['a\\~b~', 'a~b~'],
            ['C~, x~ y', 'C~, x~ y'],
            ['~a~~b~', '<sub>a</sub><sub>b</sub>'],
            ['\\~~x~', '~<sub>x</sub>'],
            ['a~~~x~', 'a~~~x~'],
            ['~~strike~~', '<s>strike</s>'],
            ['~~a~~ ~b~', '<s>a</s> <sub>b</sub>'],
        ])('%j -> %j', (markdown, expected) => {
            expect(parseInline(markdown)).toBe(expected);
        });
    });
});
