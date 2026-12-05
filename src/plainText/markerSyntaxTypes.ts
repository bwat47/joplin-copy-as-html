import type { Parent, PhrasingContent } from 'mdast';
import type { Extension as FromMarkdownExtension } from 'mdast-util-from-markdown';
import type { Extension as MicromarkExtension } from 'micromark-util-types';

/** Parser and mdast extensions for one inline marker syntax. */
export type MarkerSyntax = {
    syntax: MicromarkExtension;
    fromMarkdown: FromMarkdownExtension;
};

interface MarkerSpan<Type extends string> extends Parent {
    type: Type;
    children: PhrasingContent[];
}

declare module 'mdast' {
    interface PhrasingContentMap {
        insert: MarkerSpan<'insert'>;
        mark: MarkerSpan<'mark'>;
        superscript: MarkerSpan<'superscript'>;
        subscript: MarkerSpan<'subscript'>;
    }

    interface RootContentMap {
        insert: MarkerSpan<'insert'>;
        mark: MarkerSpan<'mark'>;
        superscript: MarkerSpan<'superscript'>;
        subscript: MarkerSpan<'subscript'>;
    }
}

declare module 'micromark-util-types' {
    interface TokenTypeMap {
        insert: 'insert';
        insertSequence: 'insertSequence';
        insertSequenceTemporary: 'insertSequenceTemporary';
        mark: 'mark';
        markSequence: 'markSequence';
        markSequenceTemporary: 'markSequenceTemporary';
        superscript: 'superscript';
        superscriptSequence: 'superscriptSequence';
        superscriptText: 'superscriptText';
        subscript: 'subscript';
        subscriptSequence: 'subscriptSequence';
        subscriptText: 'subscriptText';
    }
}
