import { codes } from 'micromark-util-symbol';
import type { Data } from 'unified';

import { enclosedMarkerSyntax } from './enclosedMarkerSyntax';
import { pairedMarkerSyntax } from './pairedMarkerSyntax';

const MARKER_SYNTAXES = [
    pairedMarkerSyntax({
        marker: codes.plusSign,
        type: 'insert',
        sequence: 'insertSequence',
        temporary: 'insertSequenceTemporary',
    }),
    pairedMarkerSyntax({
        marker: codes.equalsTo,
        type: 'mark',
        sequence: 'markSequence',
        temporary: 'markSequenceTemporary',
    }),
    enclosedMarkerSyntax({
        marker: codes.caret,
        type: 'superscript',
        sequence: 'superscriptSequence',
        text: 'superscriptText',
        rejectAfterMarkerRun: false,
    }),
    enclosedMarkerSyntax({
        marker: codes.tilde,
        type: 'subscript',
        sequence: 'subscriptSequence',
        text: 'subscriptText',
        rejectAfterMarkerRun: true,
    }),
];

/**
 * Adds Joplin's `++insert++`, `==mark==`, `^superscript^`, and `~subscript~`
 * syntax to a remark processor. Parsed as micromark extensions so the rules
 * match Joplin's markdown-it plugins, including flanking and backslash escapes.
 * Use with remark-gfm's `singleTilde: false` so `~x~` isn't strikethrough.
 */
export function addJoplinMarkerSyntax(processor: { data(): Data }): void {
    const data = processor.data();
    const micromarkExtensions = (data.micromarkExtensions ??= []);
    const fromMarkdownExtensions = (data.fromMarkdownExtensions ??= []);

    for (const { syntax, fromMarkdown } of MARKER_SYNTAXES) {
        micromarkExtensions.push(syntax);
        fromMarkdownExtensions.push(fromMarkdown);
    }
}
