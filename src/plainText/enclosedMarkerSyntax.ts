import type { Extension as FromMarkdownExtension } from 'mdast-util-from-markdown';
import { markdownLineEnding, markdownLineEndingOrSpace, unicodeWhitespace } from 'micromark-util-character';
import { codes, types } from 'micromark-util-symbol';
import type {
    Code,
    Construct,
    Effects,
    Extension as MicromarkExtension,
    State,
    TokenizeContext,
} from 'micromark-util-types';

import type { MarkerSyntax } from './markerSyntaxTypes';

/** Node and token names for one enclosed marker. */
type EnclosedMarkerConfig = {
    marker: NonNullable<Code>;
    type: 'superscript' | 'subscript';
    sequence: 'superscriptSequence' | 'subscriptSequence';
    text: 'superscriptText' | 'subscriptText';
    /**
     * Rejects a marker directly after an unescaped run of the same marker. Set
     * for `~`, where markdown-it's strikethrough rule consumes the whole run
     * (`~~~x~` stays literal).
     */
    rejectAfterMarkerRun: boolean;
};

/**
 * Backslash escapes markdown-it-sup/sub remove from the content: ASCII
 * punctuation plus a space. For example `b\ c` -> `b c` and `a\^b` -> `a^b`.
 */
const UNESCAPE_PATTERN = /\\([ !"#$%&'()*+,./:;<=>?@[\\\]^_`{|}~-])/g;

/**
 * Creates syntax for a single-marker span such as `^sup^` or `~sub~`, matching
 * Joplin's markdown-it-sup and markdown-it-sub:
 *
 * - The content is everything up to the next unescaped marker. It must be
 *   non-empty and can't contain unescaped whitespace or line endings, so
 *   `x^2 + y^2` stays literal and `x^2^ + y^2^` has two superscripts.
 * - The content is literal text: `^a~b~^` is a superscript containing `a~b~`.
 * - Escaped characters inside the content are unescaped (`a^b\ c^` -> `b c`).
 *
 * Unlike markdown-it, the content scan doesn't skip over code spans or links
 * that contain the marker.
 */
export function enclosedMarkerSyntax(config: EnclosedMarkerConfig): MarkerSyntax {
    const construct: Construct = { name: config.type, tokenize: tokenizeEnclosedMarker };

    const syntax: MicromarkExtension = {
        text: { [config.marker]: construct },
    };

    const fromMarkdown: FromMarkdownExtension = {
        enter: {
            [config.type](token) {
                this.enter({ type: config.type, children: [] }, token);
            },
        },
        exit: {
            [config.text](token) {
                const value = this.sliceSerialize(token).replace(UNESCAPE_PATTERN, '$1');
                this.enter({ type: 'text', value }, token);
                this.exit(token);
            },
            [config.type](token) {
                this.exit(token);
            },
        },
    };

    return { syntax, fromMarkdown };

    function tokenizeEnclosedMarker(this: TokenizeContext, effects: Effects, ok: State, nok: State): State {
        const previous = this.previous;
        const lastEventType = this.events[this.events.length - 1]?.[1].type;

        return start;

        function start(code: Code): State | undefined {
            if (
                config.rejectAfterMarkerRun &&
                previous === config.marker &&
                lastEventType !== types.characterEscape &&
                lastEventType !== config.type
            ) {
                return nok(code);
            }

            effects.enter(config.type);
            consumeSequence(code);
            return contentStart;
        }

        function contentStart(code: Code): State | undefined {
            if (code === config.marker) return nok(code);

            effects.enter(config.text);
            return content(code);
        }

        function content(code: Code): State | undefined {
            if (code === config.marker) {
                effects.exit(config.text);
                consumeSequence(code);
                effects.exit(config.type);
                return ok;
            }

            if (code === codes.eof || markdownLineEndingOrSpace(code) || unicodeWhitespace(code)) {
                return nok(code);
            }

            effects.consume(code);
            return code === codes.backslash ? escaped : content;
        }

        function escaped(code: Code): State | undefined {
            if (code === codes.eof || markdownLineEnding(code)) return nok(code);

            effects.consume(code);
            return content;
        }

        function consumeSequence(code: Code): void {
            effects.enter(config.sequence);
            effects.consume(code);
            effects.exit(config.sequence);
        }
    }
}
